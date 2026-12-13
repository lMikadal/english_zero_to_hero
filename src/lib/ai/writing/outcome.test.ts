import { describe, expect, it } from "vitest";
import { fakeError, fakeOk } from "../fake-client";
import { AI_ERROR_CODES } from "../port";
import { interpretWritingResult } from "./outcome";

const TEXT = "I like rice.";
const USAGE = { input: 900, output: 300, cacheRead: 0, cacheWrite: 0 };
const good = { inputIssue: "none", errors: [], corrected: TEXT, verdict: "correct", praiseTh: "เขียนได้ดีมาก" };
const fixed = {
  inputIssue: "none",
  errors: [{ original: "like", fix: "likes", type: "grammar", explainTh: "เขาเป็นคนเดียว ใช้ likes" }],
  corrected: "He likes rice.",
  verdict: "minor_errors",
  praiseTh: "ดีมาก",
};

describe("interpretWritingResult", () => {
  it("a valid answer: the feedback goes to the learner, the ledger records the call as is", () => {
    const result = fakeOk(good, { usage: USAGE });
    const r = interpretWritingResult(result, TEXT);
    expect(r.reply).toEqual({ ok: true, feedback: good });
    expect(r.ledger).toBe(result);
  });

  it("a valid answer with errors passes through unchanged", () => {
    expect(interpretWritingResult(fakeOk(fixed), "He like rice.").reply).toEqual({ ok: true, feedback: fixed });
  });

  it.each([
    ["a field missing", { ...good, praiseTh: undefined }],
    ["an extra field", { ...good, score: 10 }],
    ["six errors", { ...fixed, errors: Array(6).fill(fixed.errors[0]) }],
    ["correct with an error", { ...fixed, verdict: "correct" }],
    ["correct with a changed text", { ...good, corrected: "I like rice very much." }],
    ["needs_work without an error", { ...good, verdict: "needs_work" }],
    ["fix equal to original", { ...fixed, errors: [{ ...fixed.errors[0], fix: "like" }] }],
    ["not an object", "just text"],
  ])("invalid output (%s): ai_invalid_output to the learner, billed usage kept in the ledger as ai_unavailable", (_n, value) => {
    const r = interpretWritingResult(fakeOk(value, { usage: USAGE, model: "claude-haiku-5-5" }), value === good ? TEXT : "He like rice.");
    expect(r.reply).toEqual({ ok: false, code: "ai_invalid_output" });
    expect(r.ledger).toEqual({ kind: "error", code: "ai_unavailable", usage: USAGE, model: "claude-haiku-5-5" });
  });

  it("an ok answer without parsed JSON is invalid output", () => {
    const r = interpretWritingResult({ kind: "ok", text: "{}", usage: USAGE, model: "claude-haiku-5-5", stopReason: "end_turn" }, TEXT);
    expect(r.reply).toEqual({ ok: false, code: "ai_invalid_output" });
    expect(r.ledger).toMatchObject({ kind: "error", code: "ai_unavailable", usage: USAGE });
  });

  it.each(AI_ERROR_CODES)("port error %s: the same code to the learner and to the ledger", (code) => {
    const result = fakeError(code, { usage: USAGE, model: "claude-haiku-5-5" });
    const r = interpretWritingResult(result, TEXT);
    expect(r.reply).toEqual({ ok: false, code });
    expect(r.ledger).toBe(result);
  });
});
