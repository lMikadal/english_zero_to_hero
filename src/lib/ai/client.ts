// The real Claude adapter: the only file that loads @anthropic-ai/sdk at runtime (src/lib/ai/sdk-boundary.test.ts).
// SERVER ONLY (src/lib/client-safe.test.ts). docs/plans/ai-plan.md 3.3 and 3.6.
// - Haiku 5.5 goes to messages.create. It has no server-side fallback (a `fallbacks` list is a 400 there).
// - Sonnet 5.5 and Opus 5.5 go to beta.messages.create with `fallbacks: "default"` under the
//   server-side-fallback-2026-07-01 beta: a policy decline is re-run on Anthropic's recommended model in the same call.
// - effort is always explicit; no temperature/top_p/top_k, no `thinking` (adaptive is the default and `disabled` is a
//   400 on these models), no assistant prefill.
// - stop_reason is checked before the content is read; JSON is parsed only after a normal end.
// - every SDK error becomes a port code; nothing here logs, and no result carries the request text or the key.
import Anthropic from "@anthropic-ai/sdk";
import { aiApiKey, readAiConfig, type AiEnv } from "./config";
import { FakeClaudePort } from "./fake-client";
import type { AiErrorCode, AiUsage, ClaudePort, CompleteRequest, CompleteResult } from "./port";

export const CLAUDE_TIMEOUT_MS = 20_000;
export const CLAUDE_MAX_RETRIES = 1;
/** Fixed here so ANTHROPIC_BASE_URL in the environment can never redirect learner text to another host. */
export const CLAUDE_BASE_URL = "https://api.anthropic.com";
export const FALLBACK_BETA = "server-side-fallback-2026-07-01" satisfies Anthropic.Beta.AnthropicBeta;

type MessagesParams = Anthropic.MessageCreateParamsNonStreaming;
type BetaParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
export type BuiltRequest = { endpoint: "messages"; params: MessagesParams } | { endpoint: "beta.messages"; params: BetaParams };

/** The exact params sent for a request (pure: contract tests assert on it without any network). */
export function buildRequest(req: Omit<CompleteRequest, "signal">): BuiltRequest {
  if (req.messages.length === 0 || req.messages[0].role !== "user" || req.messages.at(-1)?.role !== "user") {
    // a programmer error, not an API failure: the conversation must start and end with a user turn
    throw new TypeError("Claude request: messages must start and end with a user turn (no assistant prefill)");
  }
  const output_config: Anthropic.OutputConfig = req.format ? { effort: req.effort, format: req.format } : { effort: req.effort };
  const base = { model: req.model, max_tokens: req.maxTokens, system: req.system, messages: req.messages, output_config };
  if (req.model === "claude-haiku-5-5") return { endpoint: "messages", params: base };
  return { endpoint: "beta.messages", params: { ...base, fallbacks: "default", betas: [FALLBACK_BETA] } };
}

/** Every SDK error class to a port code. Classes and status only: messages are for people and can change. */
export function mapSdkError(error: unknown): AiErrorCode {
  if (error instanceof Anthropic.APIUserAbortError) return "ai_timeout";
  if (error instanceof Anthropic.APIConnectionTimeoutError) return "ai_timeout";
  if (error instanceof Anthropic.APIConnectionError) return "ai_unavailable";
  if (!(error instanceof Anthropic.APIError)) return "ai_unavailable";
  // 402 billing_error (credit, payment), and the 429 codes that are spend caps rather than rate limits
  if (error instanceof Anthropic.PaymentRequiredError || error.type === "billing_error") return "ai_billing";
  if (error instanceof Anthropic.EnforcedSpendLimitReachedError || error instanceof Anthropic.ContractSpendLimitReachedError) return "ai_billing";
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return "ai_not_configured";
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.OverloadedError) return "ai_busy";
  if (error instanceof Anthropic.GatewayTimeoutError || error instanceof Anthropic.RequestTimeoutError) return "ai_timeout";
  return "ai_unavailable";
}

type AnyMessage = Anthropic.Message | Anthropic.Beta.Messages.BetaMessage;

function usageOf(m: AnyMessage): AiUsage {
  return {
    input: m.usage.input_tokens,
    output: m.usage.output_tokens,
    cacheRead: m.usage.cache_read_input_tokens ?? 0,
    cacheWrite: m.usage.cache_creation_input_tokens ?? 0,
  };
}

/** stop_reason first, then the text blocks (thinking and fallback blocks are skipped), then JSON if asked for. */
// A message came back, so its tokens are billed even when it is a failure: the error carries them for the ledger.
function readMessage(m: AnyMessage, wantJson: boolean): CompleteResult {
  const fail = (code: AiErrorCode): CompleteResult => ({ kind: "error", code, usage: usageOf(m), model: m.model });
  const stop = m.stop_reason;
  if (stop === "refusal") return fail("ai_refused");
  if (stop === "max_tokens" || stop === "model_context_window_exceeded") return fail("ai_truncated");
  if (stop !== "end_turn" && stop !== "stop_sequence") return fail("ai_unavailable");
  const texts: string[] = [];
  for (const block of m.content) if (block.type === "text") texts.push(block.text);
  if (texts.length === 0) return fail("ai_unavailable");
  const text = texts.join("");
  const ok = { kind: "ok" as const, text, usage: usageOf(m), model: m.model, stopReason: stop };
  if (!wantJson) return ok;
  try {
    return { ...ok, parsed: JSON.parse(text) as unknown };
  } catch {
    return fail("ai_unavailable");
  }
}

export type ClaudeClientOptions = {
  apiKey: string;
  /** tests only: a scripted fetch (the network guard blocks the real API in every test anyway) */
  fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  /** the eval only (src/lib/ai/eval/eval-client.ts): no SDK retry, so one call is at most one billable request */
  maxRetries?: number;
  /** the eval only: a longer timeout than the app's */
  timeoutMs?: number;
};

export function createClaudeClient({ apiKey, fetch, maxRetries = CLAUDE_MAX_RETRIES, timeoutMs = CLAUDE_TIMEOUT_MS }: ClaudeClientOptions): ClaudePort {
  // logLevel "off": the SDK's debug log (ANTHROPIC_LOG) prints request bodies, which hold learner text
  const sdk = new Anthropic({
    apiKey,
    baseURL: CLAUDE_BASE_URL,
    logLevel: "off",
    timeout: timeoutMs,
    maxRetries,
    ...(fetch ? { fetch } : {}),
  });
  return {
    async complete(request) {
      const { signal, ...rest } = request;
      const built = buildRequest(rest);
      try {
        const message: AnyMessage =
          built.endpoint === "messages"
            ? await sdk.messages.create(built.params, { signal })
            : await sdk.beta.messages.create(built.params, { signal });
        return readMessage(message, request.format !== undefined);
      } catch (error) {
        return { kind: "error", code: mapSdkError(error) };
      }
    },
  };
}

/**
 * The port for the app: null without a key; the fake when AI_CLIENT=fake (config.ts refuses that in production, so
 * there it is the real adapter and the features are off with `invalid_setting`); the real adapter otherwise.
 */
export function getClaudePort(env: AiEnv = process.env, deps: { fake?: FakeClaudePort } = {}): ClaudePort | null {
  const config = readAiConfig(env);
  const apiKey = aiApiKey(env);
  if (!config.hasKey || apiKey === undefined) return null;
  if (config.client === "fake") return deps.fake ?? new FakeClaudePort();
  return createClaudeClient({ apiKey });
}
