// A scriptable ClaudePort for unit, integration and (later) e2e tests: a queue of canned results, and a record of
// every request it received. Inject it through handler deps (like PictureSource in src/lib/server/rewards-handler.ts)
// or get it from getClaudePort() with AI_CLIENT=fake (refused in production by config.ts).
import type { AiErrorCode, AiUsage, ClaudePort, CompleteError, CompleteOk, CompleteRequest, CompleteResult } from "./port";

const NO_USAGE: AiUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** An ok result. A string is the text; any other value is the parsed structured output (text = its JSON). */
export function fakeOk(value: unknown, over: Partial<Omit<CompleteOk, "kind">> = {}): CompleteOk {
  const base: CompleteOk =
    typeof value === "string"
      ? { kind: "ok", text: value, usage: NO_USAGE, model: "claude-haiku-5-5", stopReason: "end_turn" }
      : { kind: "ok", text: JSON.stringify(value), parsed: value, usage: NO_USAGE, model: "claude-haiku-5-5", stopReason: "end_turn" };
  return { ...base, ...over };
}

/** An error result; `billed` = the usage and model the API reported with it (a truncated or refused answer). */
export function fakeError(code: AiErrorCode, billed: Pick<CompleteError, "usage" | "model"> = {}): CompleteResult {
  return { kind: "error", code, ...billed };
}

export class FakeClaudePort implements ClaudePort {
  readonly calls: CompleteRequest[] = [];
  private readonly queue: CompleteResult[];

  constructor(results: CompleteResult[] = []) {
    this.queue = [...results];
  }

  push(...results: CompleteResult[]): void {
    this.queue.push(...results);
  }

  get remaining(): number {
    return this.queue.length;
  }

  async complete(request: CompleteRequest): Promise<CompleteResult> {
    this.calls.push(request);
    if (request.signal?.aborted) return { kind: "error", code: "ai_timeout" };
    const next = this.queue.shift();
    // a test that forgot to script an answer must fail, not get an invented one
    if (!next) throw new Error("FakeClaudePort: no scripted result left for this call");
    return next;
  }
}
