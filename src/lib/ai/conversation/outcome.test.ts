import { describe, expect, it } from "vitest";
import { fakeError, fakeOk } from "../fake-client";
import { AI_ERROR_CODES } from "../port";
import { interpretConversationResult } from "./outcome";

const MESSAGE = "I go to the market yesterday.";
const USAGE = { input: 900, output: 120, cacheRead: 0, cacheWrite: 0 };
const good = { correction: null, reply: "Nice! What did you buy?", replyTh: "ดีจัง คุณซื้ออะไร", tipsTh: [] };
const tips = ["ใช้ went เมื่อเล่าเรื่องเมื่อวาน"];
const turn = (turnIndex: number) => ({ learnerMessage: MESSAGE, turnIndex });

describe("interpretConversationResult", () => {
  it("turn 1 of 8: the reply, not done, 7 turns left; the ledger records the call as is", () => {
    const result = fakeOk(good, { usage: USAGE });
    const r = interpretConversationResult(result, turn(0));
    expect(r.reply).toEqual({ ok: true, reply: good.reply, replyTh: good.replyTh, correction: null, tipsTh: [], done: false, turnsLeft: 7 });
    expect(r.ledger).toBe(result);
  });

  it("turn 7: one turn left, not done", () => {
    expect(interpretConversationResult(fakeOk(good), turn(6)).reply).toMatchObject({ ok: true, done: false, turnsLeft: 1 });
  });

  it("turn 8 (the last): done is set by the server whatever the model says, 0 turns left, tips kept", () => {
    const r = interpretConversationResult(fakeOk({ ...good, tipsTh: tips }), turn(7));
    expect(r.reply).toEqual({ ok: true, reply: good.reply, replyTh: good.replyTh, correction: null, tipsTh: tips, done: true, turnsLeft: 0 });
  });

  it("tips before the last turn are dropped", () => {
    expect(interpretConversationResult(fakeOk({ ...good, tipsTh: tips }), turn(2)).reply).toMatchObject({ tipsTh: [] });
  });

  it("a correction of the learner's last message passes through", () => {
    const correction = { original: "I go", fix: "I went", explainTh: "เมื่อวาน ใช้ went" };
    expect(interpretConversationResult(fakeOk({ ...good, correction }), turn(0)).reply).toMatchObject({ ok: true, correction });
  });

  it.each([
    ["a Thai reply", { ...good, reply: "ดีจัง" }],
    ["a correction of words the learner did not write", { ...good, correction: { original: "she go", fix: "she went", explainTh: "ใช้ went" } }],
    ["not an object", "Nice!"],
  ])("invalid output (%s): ai_invalid_output to the learner, billed usage kept in the ledger as ai_unavailable", (_n, value) => {
    const r = interpretConversationResult(fakeOk(value, { usage: USAGE, model: "claude-haiku-5-5" }), turn(0));
    expect(r.reply).toEqual({ ok: false, code: "ai_invalid_output" });
    expect(r.ledger).toEqual({ kind: "error", code: "ai_unavailable", usage: USAGE, model: "claude-haiku-5-5" });
  });

  it("an ok answer without parsed JSON is invalid output", () => {
    const r = interpretConversationResult({ kind: "ok", text: "{}", usage: USAGE, model: "claude-haiku-5-5", stopReason: "end_turn" }, turn(0));
    expect(r.reply).toEqual({ ok: false, code: "ai_invalid_output" });
  });

  it.each(AI_ERROR_CODES)("port error %s: the same code to the learner and to the ledger", (code) => {
    const result = fakeError(code, { usage: USAGE, model: "claude-haiku-5-5" });
    const r = interpretConversationResult(result, turn(0));
    expect(r.reply).toEqual({ ok: false, code });
    expect(r.ledger).toBe(result);
  });
});
