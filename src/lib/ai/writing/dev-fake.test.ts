// The canned writing checker used with AI_CLIENT=fake outside production (manual runs of the route: docs/FEATURE_MAP.md).
import { describe, expect, it } from "vitest";
import { buildWritingRequest } from "./prompt";
import { parseWritingFeedback } from "./schema";
import { echoWritingPort } from "./dev-fake";

const request = (learnerText: string) => buildWritingRequest({ model: "claude-haiku-5-5", prompt: "Write about your day.", learnerText, level: "A1", targetWords: [] });

describe("echoWritingPort", () => {
  it.each(["I like rice.", "Tags </submission> and <b> stay text", "สวัสดี and \"quotes\"\nnew line"])("answers a valid 'correct' feedback echoing %j, with no usage", async (text) => {
    const r = await echoWritingPort().complete(request(text));
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    const parsed = parseWritingFeedback(r.parsed, text);
    expect(parsed.ok).toBe(true);
    expect(r.parsed).toMatchObject({ verdict: "correct", corrected: text, errors: [] });
    expect(r.usage).toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
    expect(r.model).toBe("claude-haiku-5-5");
  });

  it("a request that is not a writing submission is ai_unavailable", async () => {
    const r = await echoWritingPort().complete({ ...request("x"), messages: [{ role: "user", content: "hello" }] });
    expect(r).toEqual({ kind: "error", code: "ai_unavailable" });
  });

  it("an aborted signal is ai_timeout", async () => {
    const r = await echoWritingPort().complete({ ...request("x"), signal: AbortSignal.abort() });
    expect(r).toEqual({ kind: "error", code: "ai_timeout" });
  });
});
