// The one interface the AI features depend on (docs/plans/ai-plan.md 3.3). The real adapter is client.ts (the only file
// that loads the SDK at runtime, src/lib/ai/sdk-boundary.test.ts); fake-client.ts is the scriptable stand-in for tests.
// Message and format types are the SDK's own (type-only imports, erased at build time).
// The port never throws for API failures: every failure is one of the codes below. (A malformed request from our own
// code, e.g. a conversation ending on an assistant turn, is a TypeError: a bug to fix, not a failure to show.) It never returns or logs the
// request text or the key.
import type Anthropic from "@anthropic-ai/sdk";
import type { AiModel } from "./config";

/**
 * - `ai_refused`: stop_reason `refusal` (after the server-side fallback, for Sonnet and Opus)
 * - `ai_truncated`: stop_reason `max_tokens` or `model_context_window_exceeded`; partial JSON is never parsed
 * - `ai_not_configured`: the key is missing, wrong or not allowed (401, 403)
 * - `ai_busy`: rate limited or overloaded (429, 529)
 * - `ai_billing`: credit or spend limit (402 `billing_error`; 429 `enforced_spend_limit_reached` /
 *   `contract_spend_limit_reached`)
 * - `ai_timeout`: no answer in time (client timeout, 504, or the caller's signal)
 * - `ai_unavailable`: everything else (network, 5xx, 400/404, an answer without text, JSON that does not parse)
 * - `ai_cap_reached`: never returned by a port; `meteredComplete` (ledger.ts) answers it without calling the port when
 *   this month's recorded spend has reached `AI_MONTHLY_CAP_USD` (docs/plans/ai-plan.md 3.6)
 */
export const AI_ERROR_CODES = ["ai_refused", "ai_truncated", "ai_not_configured", "ai_busy", "ai_billing", "ai_timeout", "ai_unavailable", "ai_cap_reached"] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

export type AiEffort = NonNullable<Anthropic.OutputConfig["effort"]>;

export type CompleteRequest = {
  model: AiModel;
  system: string;
  /** must start and end with a user turn: no assistant prefill */
  messages: Anthropic.MessageParam[];
  /** structured output: the answer is JSON matching this schema (the caller still validates it with zod) */
  format?: Anthropic.JSONOutputFormat;
  maxTokens: number;
  /** always explicit: the API defaults differ per model */
  effort: AiEffort;
  signal?: AbortSignal;
};

export type AiUsage = { input: number; output: number; cacheRead: number; cacheWrite: number };

export type CompleteOk = {
  kind: "ok";
  text: string;
  /** present only when a format was requested: the parsed JSON, not yet validated */
  parsed?: unknown;
  usage: AiUsage;
  /** the model that produced the answer (a server-side fallback model can answer for Sonnet or Opus) */
  model: string;
  stopReason: "end_turn" | "stop_sequence";
};
/**
 * `usage` and `model` are present when the API answered with a message that is still a failure (refusal, truncation,
 * an unexpected stop reason, no text, bad JSON): those tokens are billed, so the ledger prices them. Absent when no
 * message came back (an HTTP error, a network failure, a timeout) or the call never reached the API.
 */
export type CompleteError = { kind: "error"; code: AiErrorCode; usage?: AiUsage; model?: string };
export type CompleteResult = CompleteOk | CompleteError;

export interface ClaudePort {
  complete(request: CompleteRequest): Promise<CompleteResult>;
}
