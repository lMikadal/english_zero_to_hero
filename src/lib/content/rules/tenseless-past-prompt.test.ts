// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkTenselessPastPrompt, PAST_MARKERS } from "./tenseless-past-prompt";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const verbs = ["enjoy", "camp", "climb", "visit"].map((w) => vocabItem({ id: `v-${w}`, word: w, pos: "verb" }));
const tr = (th: string, accept: string[]): Exercise => ({ id: exId(72, "write", 3), type: "translate_th_en", instruction, th, accept } as Exercise);
const run = (ex: Exercise) => checkTenselessPastPrompt(buildContext(data([lessonFile(72, [], [ex])], [vocabFile(verbs)])));

describe("tenseless-past-prompt (warning): a past model answer needs a past marker in the Thai prompt", () => {
  it("warns when the model answer is in the past and the Thai has no past marker", () => {
    for (const [th, a] of [["เราสนุกกับหนังเรื่องนี้", "We enjoyed the film"], ["เราตั้งแคมป์ใกล้ทะเลสาบ", "We camped near a lake"], ["แม่น้ำเย็น", "The river was cold"], ["คุณมาถึงเมื่อไร", "When did you arrive"], ["ฉันไม่ได้พักที่โรงแรม", "I didn't stay at a hotel"], ["เราซื้อกระเป๋า", "We bought a bag"]] as const) {
      const out = run(tr(th, [a]));
      expect(out, th).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "tenseless-past-prompt", severity: "warning" });
    }
  });
  it("is quiet with a past marker: เมื่อวาน, เมื่อคืน, ที่แล้ว, วัน/ปี/สัปดาห์ก่อน", () => {
    for (const th of ["เมื่อวานเราสนุกกับหนัง", "เมื่อคืนฉันเบื่อ", "ปีที่แล้วเราตั้งแคมป์", "เมื่อสองวันก่อนแดนป่วย", "เมื่อวานนี้ฉันอยู่บ้าน"]) {
      expect(run(tr(th, ["We enjoyed the film yesterday"])), th).toEqual([]);
    }
  });
  it("a bare แล้ว (already / and then) is not a marker", () => {
    expect(run(tr("เราสนุกกับหนังแล้ว", ["We enjoyed the film"]))).toHaveLength(1);
  });
  it("is quiet when the model answer is not in the past", () => {
    expect(run(tr("เราสนุกกับหนัง", ["We enjoy the film"]))).toEqual([]);
    expect(run(tr("ฉันกำลังรอ", ["I am waiting"]))).toEqual([]);
  });
  it("is quiet for a present perfect model answer (have / has + participle): the Thai เคย / แล้ว / ไม่เคย carries that tense, not a past marker", () => {
    expect(run(tr("ฉันเคยไปเที่ยวเชียงใหม่", ["I have visited Chiang Mai"]))).toEqual([]);
    expect(run(tr("นี่คือทริปที่ดีที่สุดที่ฉันเคยไปเที่ยว", ["It is the best trip I have ever visited"]))).toEqual([]);
    expect(run(tr("มาลีไม่เคยปีนภูเขา", ["Mali has never climbed a mountain"]))).toEqual([]);
    expect(run(tr("ฉันต้องไปเที่ยว", ["I have to visit"]))).toEqual([]);
    expect(run(tr("เราสนุกกับหนังเรื่องนี้", ["We enjoyed the film"]))).toHaveLength(1);
  });
  it("is quiet for a past perfect model answer (had + participle) whose Thai has แล้ว: พอ ... ก็ ... ไปแล้ว carries the order and the past (week 40)", () => {
    expect(run(tr("พอเราไปถึง พวกเขาก็ปีนเขาไปแล้ว", ["When we arrived, they had climbed the mountain"]))).toEqual([]);
    expect(run(tr("พอเราไปถึง พวกเขาก็ปีนเขา", ["When we arrived, they had climbed the mountain"]))).toHaveLength(1);
  });
  it("is quiet for a past continuous model answer (was / were + -ing): กำลัง ... ตอนที่ carries the tense", () => {
    expect(run(tr("ฉันกำลังทำอาหารตอนที่โทรศัพท์ดัง", ["I was cooking when the phone rang"]))).toEqual([]);
    expect(run(tr("พวกเขากำลังเล่นฟุตบอล", ["They were playing football"]))).toEqual([]);
    expect(run(tr("เราสนุกกับหนังเรื่องนี้", ["We were at the film"]))).toHaveLength(1);
  });
  it("is quiet for a present passive model answer (is / are + participle): the participle is not a past form", () => {
    const bank = [...verbs, vocabItem({ id: "v-make", word: "make", pos: "verb", forms: { past: "made", pastParticiple: "made" } }), vocabItem({ id: "v-pick", word: "pick", pos: "verb" })];
    const runP = (ex: Exercise) => checkTenselessPastPrompt(buildContext(data([lessonFile(226, [], [ex])], [vocabFile(bank)])));
    expect(runP(tr("โต๊ะตัวนี้ทำจากไม้", ["This table is made of wood"]))).toEqual([]);
    expect(runP(tr("ใบชาถูกเก็บด้วยมือ", ["The tea leaves are picked by hand"]))).toEqual([]);
    expect(runP(tr("ใบชาพวกนี้ไม่ได้เก็บด้วยมือ", ["These leaves aren't picked by hand"]))).toEqual([]);
    expect(runP(tr("เราไปเที่ยวโรงงาน โต๊ะทำด้วยมือ", ["We visited the factory, and the tables are made by hand"]))).toHaveLength(1);
    // week 34: a present passive QUESTION (is / are + subject + participle) is not past either; a was / were question still needs a marker
    expect(runP(tr("แหวนวงนี้ทำจากเงินไหม", ["Is this ring made of silver"]))).toEqual([]);
    expect(runP(tr("ใบชาเก็บด้วยมือไหม", ["Are the tea leaves picked by hand"]))).toEqual([]);
    expect(runP(tr("โต๊ะตัวนี้ทำด้วยมือไหม", ["Was this table made by hand"]))).toHaveLength(1);
  });
  it("lists its markers in one place", () => {
    expect(PAST_MARKERS).toContain("เมื่อวาน");
    expect(PAST_MARKERS).toContain("ที่แล้ว");
  });
});

describe("tenseless-past-prompt (week 47): the past after wish / If only is unreal, not past time", () => {
  it("is quiet on I wish I had more time, I wish I had gone to bed earlier and If only I visited", () => {
    for (const a of ["I wish I had more time", "I wish I'd gone to bed earlier", "If only I visited Mali more", "Leo wishes he could stay up", "I wish I enjoyed my job"]) expect(run(tr("ถ้าฉันมีเวลามากกว่านี้ก็ดี", [a])), a).toEqual([]);
  });
});
