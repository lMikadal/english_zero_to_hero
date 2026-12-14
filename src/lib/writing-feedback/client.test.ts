// The browser side of POST /api/ai/writing-feedback (docs/plans/ai-plan.md 3.6, 3.9, PR 6): the request it builds, how
// it reads every answer of the route, and the Thai text of every problem. No network: a fake fetch.
import { describe, expect, it, vi } from "vitest";
import { API_WRITING_FEEDBACK, WRITING_FEEDBACK_ERROR_CODES, writingFeedbackStatus, type WritingFeedbackErrorCode } from "./contract";
import {
  buildFeedbackRequest, canRetry, dayOfExerciseId, FEEDBACK_PROBLEMS, postWritingFeedback, problemText, type FetchLike,
} from "./client";

const feedback = { inputIssue: "none", errors: [], corrected: "I eat rice.", verdict: "correct", praiseTh: "ดีมาก" };

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { status, ok: status >= 200 && status < 300, headers: { get: (n: string) => h.get(n.toLowerCase()) ?? null }, json: async () => body };
}
const fakeFetch = (res: ReturnType<typeof reply> | Error) => vi.fn<FetchLike>(async () => { if (res instanceof Error) throw res; return res; });
const req = { day: 7, exerciseId: "d007-write-01", text: "I eat rice." };
const signal = () => new AbortController().signal;

describe("dayOfExerciseId", () => {
  it("reads the day from a lesson exercise id (content/validate.ts makes the id's day the lesson's day)", () => {
    expect(dayOfExerciseId("d007-write-01")).toBe(7);
    expect(dayOfExerciseId("d172-write-06")).toBe(172);
    expect(dayOfExerciseId("d365-write-03")).toBe(365);
  });
  it("is null for a checkpoint id or anything else", () => {
    expect(dayOfExerciseId("c030-write-01")).toBeNull();
    expect(dayOfExerciseId("d000-write-01")).toBeNull();
    expect(dayOfExerciseId("x")).toBeNull();
  });
});

describe("buildFeedbackRequest", () => {
  it("names the day, the exercise and the trimmed text, nothing else", () => {
    expect(buildFeedbackRequest("d007-write-01", "  I eat rice. \n")).toEqual({ ok: true, request: req });
  });
  it("too long after trimming (over 1500 characters) is too_long: never sent", () => {
    expect(buildFeedbackRequest("d007-write-01", "a".repeat(1501))).toEqual({ ok: false, code: "too_long" });
    expect(buildFeedbackRequest("d007-write-01", ` ${"a".repeat(1500)} `).ok).toBe(true);
  });
  it("an empty text or an id the route refuses is invalid_request", () => {
    expect(buildFeedbackRequest("d007-write-01", "   ")).toEqual({ ok: false, code: "invalid_request" });
    expect(buildFeedbackRequest("c030-write-01", "I eat rice.")).toEqual({ ok: false, code: "invalid_request" });
  });
});

describe("postWritingFeedback", () => {
  it("POSTs the JSON request to the route with the caller's abort signal, and returns the feedback", async () => {
    const f = fakeFetch(reply(200, { ok: true, feedback }));
    const s = signal();
    expect(await postWritingFeedback(f)(req, s)).toEqual({ kind: "ok", feedback });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(API_WRITING_FEEDBACK);
    expect(init).toMatchObject({ method: "POST", headers: { "content-type": "application/json" }, signal: s });
    expect(JSON.parse(init.body)).toEqual(req);
  });

  it.each(WRITING_FEEDBACK_ERROR_CODES)("reads the route's error %s", async (code) => {
    const f = fakeFetch(reply(writingFeedbackStatus(code), { ok: false, code }));
    expect(await postWritingFeedback(f)(req, signal())).toEqual({ kind: "error", code });
  });

  it("ai_busy carries Retry-After in seconds when the route sends it", async () => {
    const f = fakeFetch(reply(429, { ok: false, code: "ai_busy" }, { "Retry-After": "125" }));
    expect(await postWritingFeedback(f)(req, signal())).toEqual({ kind: "error", code: "ai_busy", retryAfterSeconds: 125 });
    const bad = fakeFetch(reply(429, { ok: false, code: "ai_busy" }, { "Retry-After": "soon" }));
    expect(await postWritingFeedback(bad)(req, signal())).toEqual({ kind: "error", code: "ai_busy" });
  });

  it("400 invalid_body is invalid_request", async () => {
    const f = fakeFetch(reply(400, { error: "invalid_body" }));
    expect(await postWritingFeedback(f)(req, signal())).toEqual({ kind: "error", code: "invalid_request" });
  });

  it("a thrown fetch, an unknown code or a body that is not JSON is network", async () => {
    expect(await postWritingFeedback(fakeFetch(new TypeError("Failed to fetch")))(req, signal())).toEqual({ kind: "error", code: "network" });
    expect(await postWritingFeedback(fakeFetch(reply(500, { ok: false, code: "boom" })))(req, signal())).toEqual({ kind: "error", code: "network" });
    const notJson = { ...reply(502, null), json: async () => { throw new SyntaxError("x"); } };
    expect(await postWritingFeedback(vi.fn<FetchLike>(async () => notJson))(req, signal())).toEqual({ kind: "error", code: "network" });
  });

  it("a 200 whose feedback has the wrong shape is not shown (ai_invalid_output)", async () => {
    for (const bad of [{ ...feedback, verdict: "great" }, { ...feedback, errors: [{ original: 1 }] }, { ...feedback, praiseTh: null }, null]) {
      const f = fakeFetch(reply(200, { ok: true, feedback: bad }));
      expect(await postWritingFeedback(f)(req, signal())).toEqual({ kind: "error", code: "ai_invalid_output" });
    }
  });
});

describe("problemText and canRetry", () => {
  it("covers every route code plus the client's own problems", () => {
    const all: readonly string[] = FEEDBACK_PROBLEMS;
    for (const code of WRITING_FEEDBACK_ERROR_CODES) expect(all).toContain(code);
    for (const code of ["offline", "network", "too_long", "invalid_request"]) expect(all).toContain(code);
  });

  it("uses the plan's Thai messages (3.6) and says what to do next", () => {
    const expected: Partial<Record<WritingFeedbackErrorCode, string>> = {
      ai_not_configured: "ตอนนี้ยังใช้ AI ตรวจไม่ได้ (ยังไม่ได้ตั้งค่า)",
      ai_billing: "เครดิต AI ของบัญชีหมดหรือถึงวงเงินที่ตั้งไว้แล้ว ให้เจ้าของเติมเครดิตหรือปรับวงเงินที่ platform.claude.com คำตอบของคุณบันทึกไว้แล้ว",
      ai_cap_reached: "งบ AI ของเดือนนี้ที่ตั้งไว้ในแอปหมดแล้ว",
      ai_busy: "AI ไม่ว่างตอนนี้ ลองใหม่ในอีกสักครู่",
      ai_unavailable: "ติดต่อ AI ไม่ได้ ลองใหม่อีกครั้ง",
      ai_timeout: "ติดต่อ AI ไม่ได้ ลองใหม่อีกครั้ง",
      ai_refused: "ตรวจข้อนี้ไม่ได้ ลองใหม่",
      ai_truncated: "ตรวจข้อนี้ไม่ได้ ลองใหม่",
      ai_invalid_output: "ตรวจข้อนี้ไม่ได้ ลองใหม่",
    };
    for (const [code, text] of Object.entries(expected)) expect(problemText(code as WritingFeedbackErrorCode)).toBe(text);
    expect(problemText("offline")).toMatch(/^ต้องใช้อินเทอร์เน็ต/);
    expect(problemText("network")).toBe("ติดต่อ AI ไม่ได้ ลองใหม่อีกครั้ง");
    for (const code of FEEDBACK_PROBLEMS) expect(problemText(code)).toMatch(/[฀-๿]/);
  });

  it("ai_busy with Retry-After says when to try again, in seconds or whole minutes", () => {
    expect(problemText("ai_busy", 30)).toBe("AI ไม่ว่างตอนนี้ ลองใหม่ได้ในอีก 30 วินาที");
    expect(problemText("ai_busy", 60)).toBe("AI ไม่ว่างตอนนี้ ลองใหม่ได้ในอีก 1 นาที");
    expect(problemText("ai_busy", 61)).toBe("AI ไม่ว่างตอนนี้ ลองใหม่ได้ในอีก 2 นาที");
    expect(problemText("ai_busy", 3600)).toBe("AI ไม่ว่างตอนนี้ ลองใหม่ได้ในอีก 60 นาที");
  });

  it("offers a retry only where trying again can help", () => {
    const retry = FEEDBACK_PROBLEMS.filter(canRetry).sort();
    expect(retry).toEqual(["ai_busy", "ai_invalid_output", "ai_refused", "ai_timeout", "ai_truncated", "ai_unavailable", "network", "offline"]);
  });
});
