// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { causativeVariants, checkBeUsedToForm, checkCausativeAccept, checkUsedToIng } from "./used-to-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string, past?: string, pp?: string) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms: past && pp ? { past, pastParticiple: pp } : undefined });
const noun = (word: string) => vocabItem({ id: `v-${word}-n`, word, pos: "noun" });
const BANK = [vb("live"), vb("eat", "ate", "eaten"), vb("drive", "drove", "driven"), vb("get", "got", "got"), vb("go", "went", "gone"), vb("play"), vb("smoke"), vb("cut", "cut", "cut"),
  vb("make", "made", "made"), vb("repair"), vb("check"), vb("wash"), vb("work"), vb("cook"), vb("wake"), vb("take", "took", "taken"),
  noun("work"), noun("cook"), noun("heat"), noun("food"), noun("morning"), noun("building"), noun("hair"), noun("phone"), noun("car"), noun("bread"), noun("meeting")];
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const say = (text: string, day = 340): Exercise => ({ id: exId(day, "speak"), type: "repeat_after_me", instruction, text });
const ctxOf = (ex: Exercise, day = 340) => buildContext(data([lessonFile(day, [], [ex])], [vocabFile(BANK)]));
const card = (en: string): Exercise => ({ id: exId(340, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ข", examples: [{ en, th: "ค" }], structures: ["be-used-to"] });
const tr = (accept: string[]): Exercise => ({ id: exId(340, "write"), type: "translate_th_en", instruction, th: "ฉันไปตัดผมมา", accept });

describe("be-used-to-form (error): be / get used to + a base verb (I am used to live here) is wrong: be used to takes a noun or verb-ing", () => {
  const run = (t: string) => tags(checkBeUsedToForm(ctxOf(say(t))));
  it("is an error after a person subject + be, and after get / got / getting", () => {
    for (const t of ["I am used to live here.", "I'm used to eat spicy food.", "She isn't used to drive on the left.", "We are getting used to live in Bangkok.", "You will get used to play here.",
      "Emma got used to smoke.", "Are you used to eat rice?", "Leo's used to drive to school."]) expect(run(t), t).toEqual(["be-used-to-form:error"]);
  });
  it("is quiet on the right forms, on the old used to + base verb, on the passive is used to + verb and on a verb that is also a noun", () => {
    for (const t of ["I am used to living here.", "I'm used to the heat.", "She got used to it.", "I used to live in Chiang Mai.", "Did you use to play football?", "This knife is used to cut bread.",
      "It is used to make bread.", "I am used to work.", "He is used to hard work."]) expect(run(t), t).toEqual([]);
  });
  it("does not read grammar cards (they show the wrong form on purpose)", () => {
    expect(tags(checkBeUsedToForm(ctxOf(card("I am used to live here."))))).toEqual([]);
  });
});

describe("used-to-ing (error): used to + verb-ing without be / get (I used to living) mixes the two structures", () => {
  const run = (t: string) => tags(checkUsedToIng(ctxOf(say(t))));
  it("is an error on used to / use to + a verb-ing", () => {
    for (const t of ["I used to living in Chiang Mai.", "Ray used to smoking.", "Did you use to playing football?", "We used to eating rice every day."]) expect(run(t), t).toEqual(["used-to-ing:error"]);
  });
  it("is quiet on be / get used to + -ing, on used to + a base verb and on -ing nouns", () => {
    for (const t of ["I am used to living here.", "She is getting used to driving.", "He got used to waking up early.", "I'm not used to cooking.", "I used to live here.", "I used to the morning.",
      "We were used to working late.", "You'll get used to eating with a spoon.", "Emma's not used to taking off her shoes.", "Leo's getting used to waking up early."]) expect(run(t), t).toEqual([]);
  });
});

describe("causative-accept (error): an accepted have + something + participle needs the get form too, and the other way round", () => {
  it("builds the other verb in the same tense", () => {
    expect(causativeVariants("I had my hair cut")).toEqual(["I got my hair cut"]);
    expect(causativeVariants("I got my hair cut yesterday")).toEqual(["I had my hair cut yesterday"]);
    expect(causativeVariants("Dan is having his car repaired")).toEqual(["Dan is getting his car repaired"]);
    expect(causativeVariants("Leo gets his bike checked every month")).toEqual(["Leo has his bike checked every month"]);
    expect(causativeVariants("You should have your eyes checked")).toEqual(["You should get your eyes checked"]);
    // the present perfect has no clean get form (I've got my hair cut reads as have got = own): nothing is asked
    expect(causativeVariants("Have you had your hair cut?")).toEqual([]);
    expect(causativeVariants("I've had my phone repaired")).toEqual([]);
    expect(causativeVariants("I have finished the work")).toEqual([]);
    expect(causativeVariants("I have a friend called Tom")).toEqual([]);
  });
  it("is an error when the other form is missing, quiet when both are there", () => {
    const run = (accept: string[]) => tags(checkCausativeAccept(ctxOf(tr(accept))));
    expect(run(["I had my hair cut"])).toEqual(["causative-accept:error"]);
    expect(run(["I got my phone repaired"])).toEqual(["causative-accept:error"]);
    expect(run(["I had my hair cut", "I got my hair cut"])).toEqual([]);
    expect(run(["I cut my hair at the hairdresser's"])).toEqual([]);
  });
});
