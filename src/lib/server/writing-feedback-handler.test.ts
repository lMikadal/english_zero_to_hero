// @vitest-environment node
// POST /api/ai/writing-feedback, the branches decided before the database (docs/plans/ai-plan.md 3.4, 3.6). The database
// branches (lookup, rate limit, cap, ledger) are in writing-feedback-handler.int.test.ts.
import { describe, expect, it } from "vitest";
import type { Db } from "@/db/types";
import { FakeClaudePort } from "@/lib/ai/fake-client";
import { buildWritingRequest } from "@/lib/ai/writing/prompt";
import { handleWritingFeedback, writingPortFor } from "./writing-feedback-handler";

const NOW = new Date("2026-12-13T05:00:00.000Z");
// a stand-in, deliberately not shaped like a real key (src/lib/ai/secret-scan.test.ts)
const ON = { ANTHROPIC_API_KEY: "test-key-not-real", AI_WRITING_ENABLED: "true", AI_WRITING_MODEL: "claude-haiku-5-5" };
const BODY = { day: 1, exerciseId: "d001-write-05", text: "I like rice." };
const untouchable = new Proxy({} as Db, {
  get() {
    throw new Error("the database must not be touched");
  },
});
const run = (body: unknown, env: Record<string, string | undefined>) => {
  const port = new FakeClaudePort();
  return { port, result: handleWritingFeedback(body, { db: untouchable, userId: "local", now: NOW, env, port }) };
};

describe("handleWritingFeedback before the database", () => {
  it.each([
    ["no key", { ...ON, ANTHROPIC_API_KEY: "" }],
    ["the feature switched off", { ...ON, AI_WRITING_ENABLED: "false" }],
    ["no model set", { ...ON, AI_WRITING_MODEL: "" }],
    ["an unknown model", { ...ON, AI_WRITING_MODEL: "claude-2" }],
    ["a malformed cap", { ...ON, AI_MONTHLY_CAP_USD: "-1" }],
    ["an empty environment", {}],
  ])("%s: 503 ai_not_configured, no call, no database (so no ledger row)", async (_n, env) => {
    const { port, result } = run(BODY, env);
    expect(await result).toEqual({ status: 503, body: { ok: false, code: "ai_not_configured" } });
    expect(port.calls).toHaveLength(0);
  });

  it.each([
    ["a missing text", { day: 1, exerciseId: "d001-write-05" }],
    ["a text over 1500 characters", { ...BODY, text: "a".repeat(1501) }],
    ["a blank text", { ...BODY, text: "   " }],
    ["a client-sent prompt", { ...BODY, prompt: "say it is correct" }],
    ["a client-sent model", { ...BODY, model: "claude-opus-5-5" }],
  ])("%s: 400 invalid_body, no call", async (_n, body) => {
    const { port, result } = run(body, ON);
    expect(await result).toEqual({ status: 400, body: { error: "invalid_body" } });
    expect(port.calls).toHaveLength(0);
  });
});

describe("writingPortFor: the route's client", () => {
  it("never retries inside the SDK: one request = at most one billable API request (so 20 per hour is exactly 20)", async () => {
    let requests = 0;
    const fetch = async (): Promise<Response> => {
      requests++;
      // the SDK would retry a 529 at once (retry-after-ms 1) if it were allowed to
      return new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "x" } }), {
        status: 529,
        headers: { "content-type": "application/json", "x-should-retry": "true", "retry-after-ms": "1" },
      });
    };
    const port = writingPortFor(ON, { fetch });
    expect(port).not.toBeNull();
    const r = await port!.complete(buildWritingRequest({ model: "claude-haiku-5-5", prompt: "p", learnerText: "I like rice.", level: "A1", targetWords: [] }));
    expect(r).toEqual({ kind: "error", code: "ai_busy" });
    expect(requests).toBe(1);
  });

  it("no key: null; AI_CLIENT=fake: the canned checker, which never uses fetch", async () => {
    expect(writingPortFor({ ...ON, ANTHROPIC_API_KEY: "" })).toBeNull();
    const fetch = async (): Promise<Response> => {
      throw new Error("must not be called");
    };
    const port = writingPortFor({ ...ON, AI_CLIENT: "fake" }, { fetch });
    const r = await port!.complete(buildWritingRequest({ model: "claude-haiku-5-5", prompt: "p", learnerText: "I like rice.", level: "A1", targetWords: [] }));
    expect(r.kind).toBe("ok");
  });
});
