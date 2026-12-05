// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkLonePastPerfect, checkPastPerfectForm, checkReflexiveForm, checkThereWasPlural } from "./past-perfect-form";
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

describe("lone-past-perfect (warning): had + participle with nothing earlier to refer to (review PR 110)", () => {
  const vbs = [...bank, vb("cancel", "cancelled", "cancelled"), vb("survive", "survived", "survived"), vb("fall", "fell", "fallen"), vb("call", "called", "called"), vb("find", "found", "found"), vb("arrive", "arrived", "arrived")];
  const runL = (ex: Exercise) => checkLonePastPerfect(buildContext(data([lessonFile(277, [], [ex])], [vocabFile(vbs)])));
  const dict = (audioText: string): Exercise => ({ id: exId(277, "listen"), type: "dictation", instruction, audioText });
  it("warns on a dictation or a listening line with a lone past perfect, or one right after a present-tense sentence", () => {
    for (const t of ["The old tree had survived the storm.", "Ann: Is their captain playing? Leo: No. He has a small injury to his leg. He had fallen in the previous match."]) {
      const out = runL(dict(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "lone-past-perfect", severity: "warning" });
    }
    expect(runL({ id: exId(277, "write"), type: "arrange_words", instruction, words: ["x"], answer: "The airline had cancelled our connection" } as Exercise)).toHaveLength(1);
  });
  it("is quiet with an anchor (before, after, by the time, when, already, realised, previous) or a past-simple sentence before it", () => {
    for (const t of ["The bus had left before we arrived.", "By the time we arrived, the bus had left.", "When we arrived, the bus had gone.", "The bus had already gone.", "I realised that I had left my bag.", "The driver called me. He had found it on a seat.", "The previous week the owner had almost burned some cakes."]) expect(runL(dict(t)), t).toEqual([]);
  });
});

describe("lone-past-perfect (week 46): had + participle in the if clause of a third conditional is not a narrative past perfect", () => {
  const vbs = [...bank, vb("take", "took", "taken"), vb("miss", "missed", "missed"), vb("set", "set", "set")];
  const runL = (ex: Exercise) => checkLonePastPerfect(buildContext(data([lessonFile(316, [], [ex])], [vocabFile(vbs)])));
  it("is quiet on If she had taken her phone, she wouldn't have missed the flight", () => {
    for (const t of ["If she had taken her phone, she wouldn't have missed the flight.", "If I'd taken it, I would've been fine.", "She would not have missed it if she had taken her phone."]) expect(runL({ id: exId(316, "listen"), type: "dictation", instruction, audioText: t }), t).toEqual([]);
  });
});

describe("lone-past-perfect (week 47): wish / If only + had + participle is a regret, not a narrative past perfect", () => {
  const vbs = [...bank, vb("start", "started", "started"), vb("check", "checked", "checked")];
  const runL = (ex: Exercise) => checkLonePastPerfect(buildContext(data([lessonFile(324, [], [ex])], [vocabFile(vbs)])));
  it("is quiet on I wish I had never started smoking and If only I had checked it, right after a present sentence", () => {
    for (const t of ["I can't run now. I wish I had never started smoking.", "I wish I'd taken my umbrella.", "If only I had checked my bag.", "Ray wishes he had never started."])
      expect(runL({ id: exId(324, "listen"), type: "dictation", instruction, audioText: t }), t).toEqual([]);
  });
  it("still warns on a lone narrative past perfect without wish", () => {
    expect(runL({ id: exId(324, "listen"), type: "dictation", instruction, audioText: "I can't run now. I had never started smoking." })).toHaveLength(1);
  });
});
