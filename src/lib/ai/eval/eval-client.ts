// The client of the paid eval run (scripts/ai-eval.ts). SERVER ONLY. The real adapter of client.ts with two changes,
// so the spend cap is a real bound: no SDK retry (the app's client retries once, which can make one call two billable
// requests) and a 60 s timeout (a long answer of Opus can pass the app's 20 s, and a timed-out request may still be
// billed). The app's defaults are unchanged (client.test.ts).
import { aiApiKey, readAiConfig, type AiEnv } from "../config";
import { createClaudeClient, type ClaudeClientOptions } from "../client";
import type { ClaudePort } from "../port";

export const EVAL_CLIENT_OPTIONS = { maxRetries: 0, timeoutMs: 60_000 } as const;

/** null without a key. `deps.fetch` is for tests only (scripted responses). */
export function createEvalPort(env: AiEnv, deps: { fetch?: ClaudeClientOptions["fetch"] } = {}): ClaudePort | null {
  const apiKey = aiApiKey(env);
  if (!readAiConfig(env).hasKey || apiKey === undefined) return null;
  return createClaudeClient({ apiKey, ...EVAL_CLIENT_OPTIONS, ...(deps.fetch ? { fetch: deps.fetch } : {}) });
}
