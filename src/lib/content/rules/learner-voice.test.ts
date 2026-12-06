// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkLearnerSampleVoice, LEARNER_VOICE_FIELDS } from "./learner-voice";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

type Turn = { partner: { en: string; th?: string }; sample: { en: string; th: string } };
const turn = (sampleTh: string, partnerTh = "สวัสดีครับ มีอะไรให้ช่วยไหมครับ"): Turn => ({ partner: { en: "Hello. Can I help you?", th: partnerTh }, sample: { en: "Yes, please.", th: sampleTh } });
const roleplay = (turns: Turn[]): Exercise => ({
  id: exId(339, "speak", 2), type: "roleplay", instruction, scenario: { en: "At a school.", th: "ที่โรงเรียน" }, aiRole: "a receptionist",
  goals: [{ en: "Register", th: "ลงทะเบียน" }], turns,
});
const sampleItem = (th: string): Exercise => ({ id: exId(339, "write", 3), type: "use_in_sentence", instruction, vocabId: "v-visit", prompt: "เล่าว่าเคยไปเยี่ยมใคร", samples: [{ en: "I visited my friend.", th }] });
const translate = (th: string): Exercise => ({ id: exId(339, "write", 4), type: "translate_th_en", instruction, th, accept: ["I am Nok."] });
const run = (exs: Exercise[]) => checkLearnerSampleVoice(buildContext(data([lessonFile(339, [], exs)], [vocabFile([vocabItem({ id: "v-visit", pos: "verb" })])])));
const neutral = (n: number) => Array.from({ length: n }, () => turn("ได้ค่ะ ฉันชื่อนก"));

describe("learner-sample-voice: the learner's own Thai lines use one voice (ฉัน / ค่ะ / คะ, the owner's choice 2026-12-06)", () => {
  it("reads exactly the learner's own lines: roleplay turns[].sample.th and use_in_sentence samples[].th", () => {
    expect(LEARNER_VOICE_FIELDS).toEqual(["roleplay turns[].sample.th", "use_in_sentence samples[].th"]);
  });
  it("is an error for ครับ or the pronoun ผม in a roleplay sample, naming the turn", () => {
    const out = run([roleplay([turn("สวัสดีครับ"), turn("ผมชื่อนก"), turn("ได้ค่ะ")])]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ rule: "learner-sample-voice", file: "content/lessons/day-339.json", id: "d339-speak-02" });
    expect(out[0].severity).toBeUndefined();
    expect(out[0].message).toContain("turns[0].sample.th");
    expect(out[0].message).toContain("ครับ");
    expect(out[1].message).toContain("turns[1].sample.th");
    expect(out[1].message).toContain("ผม");
  });
  it("is an error for ผม / ครับ in a use_in_sentence sample", () => {
    expect(run([sampleItem("ผมไปเยี่ยมเพื่อนครับ")])).toMatchObject([{ rule: "learner-sample-voice", id: "d339-write-03" }]);
  });
  it("is registered in checkContentRules", async () => {
    const { checkContentRules } = await import("./index");
    const out = checkContentRules(data([lessonFile(339, [], [roleplay([turn("สวัสดีครับ"), turn("ได้ค่ะ"), turn("ได้ค่ะ")])])], [vocabFile([])]));
    expect(out.filter((p) => p.rule === "learner-sample-voice")).toHaveLength(1);
  });
  it("is quiet for the chosen voice, for ผม = hair, and for words that only contain the letters (ลงคะแนน)", () => {
    expect(run([roleplay([turn("ฉันลงคะแนนให้ปิกนิกค่ะ"), turn("ต้องเอาพาสปอร์ตมาไหมคะ"), turn("ขอบคุณค่ะ")])])).toEqual([]);
    for (const th of ["ผมของฉันยาวและสีดำ", "ฉันไปตัดผมเมื่อวาน", "เขามีผมสั้น", "ทรงผมใหม่ของฉันสวย", "ฉันสระผมทุกเช้า"]) expect(run([sampleItem(th)]), th).toEqual([]);
  });
  it("flags ผม = I even when the next word starts like a hair word (หนาว, ตรงไป, ตรงเวลา, บางครั้ง, ดำน้ำ)", () => {
    for (const th of ["ผมหนาวมาก", "ผมตรงไปที่สถานี", "ผมตรงเวลาเสมอ", "ผมบางครั้งไปว่ายน้ำ", "ผมดำน้ำเป็น"]) expect(run([sampleItem(th)]), th).toMatchObject([{ rule: "learner-sample-voice" }]);
  });
  it("still skips the clear hair words, and hair after ไว้ / ดัด / ซอย / ไดร์ / เสย", () => {
    for (const th of ["ผมของฉันยาว", "ผมยาวถึงไหล่", "เธอผมสั้น", "ผมสีน้ำตาลของเขา", "ผมหยิกของแม่", "ผมร่วงเยอะ", "ฉันไว้ผมยาว", "ฉันดัดผมเมื่อวาน", "ช่างซอยผมให้ฉัน", "ฉันไดร์ผมทุกเช้า", "เขาเสยผมขึ้น"]) expect(run([sampleItem(th)]), th).toEqual([]);
  });
  it("does not read other characters' lines, translate prompts or grammar cards", () => {
    expect(run([roleplay(neutral(3).map((t) => ({ ...t, partner: { en: "Hi.", th: "สวัสดีครับ ผมชื่อแดน" } })))])).toEqual([]);
    expect(run([translate("ผมชื่อนกครับ")])).toEqual([]);
  });
});
