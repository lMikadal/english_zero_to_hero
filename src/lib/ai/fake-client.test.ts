import { describe, expect, it } from "vitest";
import { FakeClaudePort, fakeError, fakeOk } from "./fake-client";
import type { ClaudePort, CompleteRequest } from "./port";

const req = (text: string): CompleteRequest => ({
  model: "claude-haiku-5-5",
  system: "s",
  messages: [{ role: "user", content: text }],
  maxTokens: 100,
  effort: "low",
});

describe("FakeClaudePort", () => {
  it("implements the port: returns the scripted results in order and records every call", async () => {
    const fake: ClaudePort = new FakeClaudePort([fakeOk("one"), fakeError("ai_busy")]);
    expect(await fake.complete(req("a"))).toEqual({
      kind: "ok",
      text: "one",
      usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      model: "claude-haiku-5-5",
      stopReason: "end_turn",
    });
    expect(await fake.complete(req("b"))).toEqual({ kind: "error", code: "ai_busy" });
    expect((fake as FakeClaudePort).calls.map((c) => c.messages[0].content)).toEqual(["a", "b"]);
  });

  it("fakeOk takes a parsed value and overrides", () => {
    expect(fakeOk({ verdict: "correct" }, { model: "claude-sonnet-5-5", usage: { input: 10, output: 2, cacheRead: 0, cacheWrite: 0 } })).toEqual({
      kind: "ok",
      text: '{"verdict":"correct"}',
      parsed: { verdict: "correct" },
      usage: { input: 10, output: 2, cacheRead: 0, cacheWrite: 0 },
      model: "claude-sonnet-5-5",
      stopReason: "end_turn",
    });
  });

  it("push() adds results later", async () => {
    const fake = new FakeClaudePort();
    fake.push(fakeError("ai_refused"));
    expect(await fake.complete(req("x"))).toEqual({ kind: "error", code: "ai_refused" });
    expect(fake.remaining).toBe(0);
  });

  it("an unscripted call fails the test loudly instead of inventing an answer", async () => {
    await expect(new FakeClaudePort().complete(req("x"))).rejects.toThrow(/no scripted result/);
  });

  it("an aborted signal gives ai_timeout and does not use up a scripted result", async () => {
    const fake = new FakeClaudePort([fakeOk("kept")]);
    const c = new AbortController();
    c.abort();
    expect(await fake.complete({ ...req("x"), signal: c.signal })).toEqual({ kind: "error", code: "ai_timeout" });
    expect(fake.remaining).toBe(1);
    expect(fake.calls).toHaveLength(1);
  });

  it("can script an error that carries what the API billed (usage and model)", async () => {
    const usage = { input: 10, output: 20, cacheRead: 0, cacheWrite: 0 };
    const fake = new FakeClaudePort([fakeError("ai_truncated", { usage, model: "claude-sonnet-5-5" }), fakeError("ai_busy")]);
    expect(await fake.complete(req("x"))).toEqual({ kind: "error", code: "ai_truncated", usage, model: "claude-sonnet-5-5" });
    expect(await fake.complete(req("y"))).toEqual({ kind: "error", code: "ai_busy" });
  });
});
