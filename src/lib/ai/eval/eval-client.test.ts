// @vitest-environment node
// The client of the paid eval run: the real adapter with the SDK retry off and a longer timeout, so one call is at most
// one billable request. Scripted fetch only (the network guard blocks the API anyway).
import { describe, expect, it } from "vitest";
import { EVAL_CLIENT_OPTIONS, createEvalPort } from "./eval-client";
import { buildWritingRequest } from "../writing/prompt";

const req = buildWritingRequest({ model: "claude-haiku-5-5", prompt: "t", learnerText: "I like rice.", level: "A1", targetWords: [] });

describe("createEvalPort", () => {
  it("no key: no port", () => {
    expect(createEvalPort({})).toBeNull();
  });

  it("options: no SDK retry, 60 s timeout", () => {
    expect(EVAL_CLIENT_OPTIONS).toEqual({ maxRetries: 0, timeoutMs: 60_000 });
  });

  it("sends exactly one request even when the API says to retry", async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls++;
      return new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "x" } }), {
        status: 529,
        headers: { "content-type": "application/json", "x-should-retry": "true", "retry-after-ms": "1" },
      });
    };
    const port = createEvalPort({ ANTHROPIC_API_KEY: "dummy-value-not-a-key" }, { fetch: fetchImpl });
    expect(await port!.complete(req)).toEqual({ kind: "error", code: "ai_busy" });
    expect(calls).toBe(1);
  });
});
