// The browser side of POST /api/ai/conversation (docs/plans/ai-plan.md 3.5, 3.6, 3.10, PR 8): the request it builds
// from the local transcript, how it reads every answer of the route, and the Thai text of every problem. No network.
import { describe, expect, it, vi } from "vitest";
import type { FetchLike } from "@/lib/ai-ui/route-client";
import {
  API_CONVERSATION, CONVERSATION_ERROR_CODES, CONVERSATION_MAX_TOTAL_CHARS, conversationRequestSchema, conversationStatus,
  type ConversationErrorCode, type ConversationLine,
} from "./contract";
import { buildConversationRequest, CHAT_PROBLEMS, chatCanRetry, chatProblemText, postConversationTurn } from "./client";

const turn = { reply: "Nice to meet you. Where are you from?", replyTh: "ยินดีที่ได้รู้จัก คุณมาจากไหน", correction: null, tipsTh: [], done: false, turnsLeft: 7 };

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { status, ok: status >= 200 && status < 300, headers: { get: (n: string) => h.get(n.toLowerCase()) ?? null }, json: async () => body };
}
const fakeFetch = (res: ReturnType<typeof reply> | Error) => vi.fn<FetchLike>(async () => { if (res instanceof Error) throw res; return res; });
const ID = "d173-speak-03";
const req = { day: 173, exerciseId: ID, history: [], message: "Hi! I am Nok." };
const signal = () => new AbortController().signal;

/** `n` whole turns: learner, ai, learner, ai ... */
const turns = (n: number, learner = "Hello there.", ai = "Hi! How are you?"): ConversationLine[] =>
  Array.from({ length: n }, () => [{ role: "learner" as const, text: learner }, { role: "ai" as const, text: ai }]).flat();

describe("buildConversationRequest", () => {
  it("the first turn: the day from the id, an empty history (the learner speaks first) and the trimmed message", () => {
    expect(buildConversationRequest(ID, [], "  Hi! I am Nok. \n")).toEqual({ ok: true, request: req });
  });

  it("the history is exactly the local transcript in the contract's shape, and the request passes the route's own schema", () => {
    const history = turns(3);
    const built = buildConversationRequest(ID, history, "Fine, thanks.");
    expect(built).toEqual({ ok: true, request: { day: 173, exerciseId: ID, history, message: "Fine, thanks." } });
    if (built.ok) expect(conversationRequestSchema.safeParse(built.request).success).toBe(true);
  });

  it("after 8 learner turns nothing can be built: conversation_over, never a request", () => {
    expect(buildConversationRequest(ID, turns(8), "One more?")).toEqual({ ok: false, code: "conversation_over" });
    expect(buildConversationRequest(ID, turns(7), "The last one.").ok).toBe(true);
  });

  it("a conversation that would pass 3,800 characters in all ends instead of being sent (conversation_over)", () => {
    // ai lines longer than the route ever sends (a client bug or a changed bound): the total is checked before anything else
    const long = turns(5, "a".repeat(300), "b".repeat(401));
    expect(5 * 701 + 300).toBeGreaterThan(CONVERSATION_MAX_TOTAL_CHARS);
    expect(buildConversationRequest(ID, long, "c".repeat(300))).toEqual({ ok: false, code: "conversation_over" });
    // exactly the bound is still sent: 7 full turns of 300 + 200, then a message of 300
    const full = turns(7, "a".repeat(300), "b".repeat(200));
    expect(buildConversationRequest(ID, full, "c".repeat(300)).ok).toBe(true);
  });

  it("an empty message, a message over 300 characters, a broken history or an id the route refuses is invalid_request", () => {
    expect(buildConversationRequest(ID, [], "   ")).toEqual({ ok: false, code: "invalid_request" });
    expect(buildConversationRequest(ID, [], "a".repeat(301))).toEqual({ ok: false, code: "invalid_request" });
    expect(buildConversationRequest(ID, [{ role: "learner", text: "Hi" }], "Hello")).toEqual({ ok: false, code: "invalid_request" });
    expect(buildConversationRequest("c030-speak-01", [], "Hi")).toEqual({ ok: false, code: "invalid_request" });
  });
});

describe("postConversationTurn", () => {
  it("POSTs the JSON request to the route with the caller's abort signal, and returns the turn", async () => {
    const f = fakeFetch(reply(200, { ok: true, ...turn }));
    const s = signal();
    expect(await postConversationTurn(f)(req, s)).toEqual({ kind: "ok", turn: { ok: true, ...turn } });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(API_CONVERSATION);
    expect(init).toMatchObject({ method: "POST", headers: { "content-type": "application/json" }, signal: s });
    expect(JSON.parse(init.body)).toEqual(req);
  });

  it("keeps a correction and the closing tips", async () => {
    const last = { ...turn, correction: { original: "I am go", fix: "I go", explainTh: "ไม่ต้องมี am" }, tipsTh: ["ลองใช้ please"], done: true, turnsLeft: 0 };
    const f = fakeFetch(reply(200, { ok: true, ...last }));
    expect(await postConversationTurn(f)(req, signal())).toEqual({ kind: "ok", turn: { ok: true, ...last } });
  });

  it.each(CONVERSATION_ERROR_CODES)("reads the route's error %s", async (code) => {
    const f = fakeFetch(reply(conversationStatus(code), { ok: false, code }));
    expect(await postConversationTurn(f)(req, signal())).toEqual({ kind: "error", code });
  });

  it("ai_busy carries Retry-After seconds when the route sends them", async () => {
    const f = fakeFetch(reply(429, { ok: false, code: "ai_busy" }, { "Retry-After": "42" }));
    expect(await postConversationTurn(f)(req, signal())).toEqual({ kind: "error", code: "ai_busy", retryAfterSeconds: 42 });
    const g = fakeFetch(reply(429, { ok: false, code: "ai_busy" }, { "Retry-After": "soon" }));
    expect(await postConversationTurn(g)(req, signal())).toEqual({ kind: "error", code: "ai_busy" });
  });

  it("400 invalid_body is invalid_request; a thrown fetch, a body that is not JSON or an unknown answer is network", async () => {
    expect(await postConversationTurn(fakeFetch(reply(400, { error: "invalid_body" })))(req, signal())).toEqual({ kind: "error", code: "invalid_request" });
    expect(await postConversationTurn(fakeFetch(new TypeError("Failed to fetch")))(req, signal())).toEqual({ kind: "error", code: "network" });
    const notJson = { ...reply(502, null), json: async () => { throw new SyntaxError("bad"); } };
    expect(await postConversationTurn(vi.fn<FetchLike>(async () => notJson))(req, signal())).toEqual({ kind: "error", code: "network" });
    expect(await postConversationTurn(fakeFetch(reply(500, { ok: false, code: "boom" })))(req, signal())).toEqual({ kind: "error", code: "network" });
  });

  it.each([
    ["no reply", { ...turn, reply: undefined }],
    ["an empty reply", { ...turn, reply: "  " }],
    ["a reply longer than the route ever sends (it could not go back as an ai line)", { ...turn, reply: "a".repeat(201) }],
    ["a gloss that is not text", { ...turn, replyTh: 3 }],
    ["a correction without its fix", { ...turn, correction: { original: "x", explainTh: "y" } }],
    ["tips that are not a list of text", { ...turn, tipsTh: "เคล็ดลับ" }],
    ["no done", { ...turn, done: "no" }],
    ["turns left out of range", { ...turn, turnsLeft: 9 }],
  ])("a 200 with %s is ai_invalid_output (nothing is drawn)", async (_why, body) => {
    expect(await postConversationTurn(fakeFetch(reply(200, { ok: true, ...body })))(req, signal())).toEqual({ kind: "error", code: "ai_invalid_output" });
  });
});

describe("chatProblemText and chatCanRetry", () => {
  it.each(CHAT_PROBLEMS)("%s has a Thai message", (code) => {
    expect(chatProblemText(code)).toMatch(/[฀-๿]/);
  });

  it("the plan's wording where it applies to a conversation (3.6), and when to try again after ai_busy", () => {
    expect(chatProblemText("ai_billing")).toContain("platform.claude.com");
    expect(chatProblemText("ai_cap_reached")).toBe("งบ AI ของเดือนนี้ที่ตั้งไว้ในแอปหมดแล้ว");
    expect(chatProblemText("ai_busy")).toBe("AI ไม่ว่างตอนนี้ ลองใหม่ในอีกสักครู่");
    expect(chatProblemText("ai_busy", 30)).toBe("AI ไม่ว่างตอนนี้ ลองใหม่ได้ในอีก 30 วินาที");
    expect(chatProblemText("ai_busy", 300)).toBe("AI ไม่ว่างตอนนี้ ลองใหม่ได้ในอีก 5 นาที");
    expect(chatProblemText("ai_unavailable")).toBe("ติดต่อ AI ไม่ได้ ลองใหม่อีกครั้ง");
    expect(chatProblemText("offline")).toMatch(/^ต้องใช้อินเทอร์เน็ต/);
    expect(chatProblemText("ai_not_configured")).toContain("ยังไม่ได้ตั้งค่า");
    // about a conversation, not a check
    for (const code of ["ai_not_configured", "ai_refused", "locked_day", "not_roleplay_exercise"] as const) expect(chatProblemText(code)).not.toContain("ตรวจ");
  });

  it("only a problem that trying again can fix may be retried (each retry is a new paid call, on a tap only)", () => {
    const retry: ConversationErrorCode[] = ["ai_busy", "ai_unavailable", "ai_timeout", "ai_refused", "ai_truncated", "ai_invalid_output"];
    for (const code of CONVERSATION_ERROR_CODES) expect(chatCanRetry(code)).toBe(retry.includes(code));
    expect(chatCanRetry("network")).toBe(true);
    expect(chatCanRetry("offline")).toBe(true);
    expect(chatCanRetry("invalid_request")).toBe(false);
  });
});
