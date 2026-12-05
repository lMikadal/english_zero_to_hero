// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkFutureFormsAccept, checkPcFutureTime } from "./future-arrangement";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const tr = (th: string, accept: string[]): Exercise => ({ id: exId(198, "write"), type: "translate_th_en", instruction, th, accept });
const ctxOf = (ex: Exercise) => buildContext(data([lessonFile(198, [], [ex])], [vocabFile([vocabItem({ id: "v-meet", word: "meet", pos: "verb" }), vocabItem({ id: "v-look", word: "look", pos: "verb" }), vocabItem({ id: "v-hear", word: "hear", pos: "verb" })])]));

describe("future-forms-accept (error): a translation whose model is the present continuous for the future also accepts going to", () => {
  const run = (accept: string[]) => checkFutureFormsAccept(ctxOf(tr("ฉันจะไปพบแอนวันศุกร์ (นัดไว้แล้ว)", accept))).map((p) => `${p.rule}:${p.severity ?? "error"}`);
  it("asks for the going to answer", () => {
    expect(run(["I am meeting Ann on Friday"])).toEqual(["future-forms-accept:error"]);
    expect(run(["I'm meeting Ann on Friday", "On Friday I am meeting Ann"])).toEqual(["future-forms-accept:error"]);
    expect(run(["I am meeting Ann on Friday", "I am going to meet Ann on Friday"])).toEqual([]);
    expect(run(["I am reading a book"])).toEqual([]);
    expect(run(["I am going to meet Ann on Friday"])).toEqual([]);
  });
  it("does not ask for going to after I'm looking forward to (review PR 125: a feeling now, not an arrangement)", () => {
    expect(run(["I look forward to hearing from you", "I'm looking forward to hearing from you"])).toEqual([]);
    expect(run(["I look forward to meeting you on Friday", "I'm looking forward to meeting you on Friday"])).toEqual([]);
  });
});

describe("pc-future-time (warning): Thai จะ + a present continuous model answer needs a future time expression", () => {
  const run = (th: string, accept: string[]) => checkPcFutureTime(ctxOf(tr(th, accept))).map((p) => `${p.rule}:${p.severity ?? "error"}`);
  it("warns when the English has no future time expression, and only then", () => {
    expect(run("ฉันจะพบแอน", ["I am meeting Ann"])).toEqual(["pc-future-time:warning"]);
    expect(run("พรุ่งนี้ฉันจะพบแอน", ["I am meeting Ann tomorrow"])).toEqual([]);
    expect(run("ฉันกำลังอ่านหนังสือ", ["I am reading a book"])).toEqual([]);
    expect(run("ฝนกำลังจะตก", ["It is going to rain"])).toEqual([]);
    expect(run("ฉันจะพบแอนวันศุกร์", ["I will meet Ann on Friday"])).toEqual([]);
    expect(run("ถ้ามีฟ้าแลบ ฉันจะเข้าไปข้างใน", ["If there is lightning, I will go inside"])).toEqual([]); // "is lightning" is be + a noun
  });
});
