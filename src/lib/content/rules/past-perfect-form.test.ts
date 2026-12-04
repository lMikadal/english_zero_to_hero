// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkPastPerfectForm, checkReflexiveForm, checkThereWasPlural } from "./past-perfect-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string, past: string, pastParticiple: string) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms: { past, pastParticiple } });
const bank = [vb("go", "went", "gone"), vb("see", "saw", "seen"), vb("eat", "ate", "eaten"), vb("leave", "left", "left"), vb("take", "took", "taken"), vb("be", "was / were", "been"),
  vocabItem({ id: "v-person", word: "person", pos: "noun", forms: { plural: "people" } }), vocabItem({ id: "v-car", word: "car" }), vocabItem({ id: "v-house", word: "house" }),
  vocabItem({ id: "v-news", word: "news", pos: "noun", countability: "uncountable" }), vocabItem({ id: "v-rain", word: "rain", pos: "noun", countability: "uncountable" })];
const say = (text: string): Exercise => ({ id: exId(274, "speak"), type: "repeat_after_me", instruction, text });
const run = (fn: typeof checkPastPerfectForm, ex: Exercise) => fn(buildContext(data([lessonFile(274, [], [ex])], [vocabFile(bank)])));

describe("past-perfect-form (error): had + the past form where the participle differs, and had been + a past form", () => {
  it("flags had went / had saw / 'd ate / had already took and had been went", () => {
    for (const t of ["The bus had went.", "I had saw the film before.", "She'd ate lunch.", "They had already took the train.", "He hadn't saw it.", "The bus had been went."]) {
      const out = run(checkPastPerfectForm, say(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "past-perfect-form" });
      expect(out[0].severity).toBeUndefined();
    }
  });
  it("is quiet for the right participles, a past form equal to the participle and had as a main verb", () => {
    for (const t of ["The bus had gone.", "I had seen the film.", "She'd eaten lunch.", "They had left.", "He had been there.", "I had a cat.", "I'd like tea."]) expect(run(checkPastPerfectForm, say(t)), t).toEqual([]);
  });
  it("reads every accepted answer", () => {
    const ex = { id: exId(274, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["The bus had gone", "The bus had went"] } as Exercise;
    expect(run(checkPastPerfectForm, ex)).toHaveLength(1);
  });
});

describe("reflexive-form (error): hisself, theirselves and myself as the subject are not English", () => {
  it("flags hisself / theirselves / ourself and Myself + verb at the start", () => {
    for (const t of ["He did it hisself.", "They painted it theirselves.", "We made it ourself.", "Myself went to the market."]) {
      const out = run(checkReflexiveForm, say(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "reflexive-form" });
    }
  });
  it("is quiet for the right forms", () => {
    for (const t of ["He did it himself.", "They painted it themselves.", "I went to the market by myself.", "Ann and I went.", "I did it myself."]) expect(run(checkReflexiveForm, say(t)), t).toEqual([]);
  });
});

describe("there-was-plural (warning): there was + a plural noun (there were)", () => {
  it("flags there was + many / a number / a plural noun", () => {
    for (const t of ["There was many people at the market.", "There was two cars.", "There was some houses near the river.", "There wasn't any cars.", "There was a lot of people."]) {
      const out = run(checkThereWasPlural, say(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "there-was-plural", severity: "warning" });
    }
  });
  it("is quiet for there were + a plural, there was + a singular or an uncountable noun, and there will be", () => {
    for (const t of ["There were many people.", "There was a car.", "There was no rain.", "There was a lot of rain.", "There was some news.", "There will be two cars.", "There was one person."]) expect(run(checkThereWasPlural, say(t)), t).toEqual([]);
  });
});
