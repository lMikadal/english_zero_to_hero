// The canned partner used with AI_CLIENT=fake outside production (manual runs of the route: docs/FEATURE_MAP.md).
import { describe, expect, it } from "vitest";
import type { ConversationLine } from "@/lib/conversation/contract";
import { buildConversationRequest } from "./prompt";
import { parseConversationReply } from "./schema";
import { cannedPartnerPort } from "./dev-fake";

const pairs = (n: number): ConversationLine[] => Array.from({ length: n }, () => [{ role: "learner" as const, text: "Hi" }, { role: "ai" as const, text: "Hello" }]).flat();
const request = (turns: number, message = "I like football.") =>
  buildConversationRequest({ model: "claude-haiku-5-5", scenario: "s", aiRole: "r", goals: [], level: "A2", targetWords: [], history: pairs(turns), message });

describe("cannedPartnerPort", () => {
  it("answers a valid reply that depends on the turn, with no usage", async () => {
    const replies = new Set<string>();
    for (let t = 0; t < 8; t++) {
      const r = await cannedPartnerPort().complete(request(t));
      expect(r.kind).toBe("ok");
      if (r.kind !== "ok") return;
      const parsed = parseConversationReply(r.parsed, { learnerMessage: "I like football.", lastTurn: t === 7 });
      expect(parsed.ok, `turn ${t + 1}`).toBe(true);
      replies.add((r.parsed as { reply: string }).reply);
      expect(r.usage).toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
      expect(r.model).toBe("claude-haiku-5-5");
    }
    expect(replies.size).toBeGreaterThan(1);
  });

  it("is deterministic: the same turn gives the same answer", async () => {
    const a = await cannedPartnerPort().complete(request(3));
    const b = await cannedPartnerPort().complete(request(3, "something else"));
    expect(a).toEqual(b);
  });

  it("the last turn closes the conversation and gives a Thai tip", async () => {
    const r = await cannedPartnerPort().complete(request(7));
    expect(r.kind === "ok" && (r.parsed as { tipsTh: string[] }).tipsTh.length).toBeGreaterThan(0);
  });

  it("a request that is not a conversation is ai_unavailable; an aborted signal is ai_timeout", async () => {
    expect(await cannedPartnerPort().complete({ ...request(0), messages: [{ role: "user", content: "hello" }] })).toEqual({ kind: "error", code: "ai_unavailable" });
    expect(await cannedPartnerPort().complete({ ...request(0), signal: AbortSignal.abort() })).toEqual({ kind: "error", code: "ai_timeout" });
  });
});
