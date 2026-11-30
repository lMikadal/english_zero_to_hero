// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkGrammarNotYet } from "./grammar-not-yet";
import { checkTaughtWords } from "./taught-words";
import { checkUseInSentence, USE_IN_SENTENCE_SAMPLES_FROM_DAY } from "./use-in-sentence";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem, type WordSpec } from "./test-support";

type Sample = { en: string; th: string };
const item = (day: number, samples?: Sample[], vocabId = "v-visit", n = 1): Exercise => ({ id: exId(day, "write", n), type: "use_in_sentence", instruction, vocabId, prompt: "เล่าว่าเคยไปเยี่ยมใคร", ...(samples ? { samples } : {}) });
const WORDS: WordSpec[] = [{ id: "v-visit", pos: "verb", forms: { past: "visited", pastParticiple: "visited" } }, { id: "v-friend" }, { id: "v-my", word: "my", pos: "determiner" }, { id: "v-we", word: "we", pos: "pronoun" }, { id: "v-old", word: "old", pos: "adjective" }];
const ctx = (day: number, exercises: Exercise[]) => buildContext(data([lessonFile(day, WORDS.map((w) => w.id), exercises)], [vocabFile(WORDS.map(vocabItem))]));
const run = (day: number, exercises: Exercise[]) => checkUseInSentence(ctx(day, exercises));
const good: Sample = { en: "We visited my old friend.", th: "เราไปเยี่ยมเพื่อนเก่าของฉัน" };

describe("use-in-sentence (the model sentences of a use_in_sentence item)", () => {
  it("is quiet for one or two samples that hold a form of the word and are sentences", () => {
    expect(run(172, [item(172, [good, { en: "My friend visits us.", th: "เพื่อนของฉันมาเยี่ยมเรา" }])])).toEqual([]);
  });

  it("refuses a sample that does not hold a form of the target word", () => {
    const out = run(172, [item(172, [{ en: "We like my old friend.", th: "เราชอบเพื่อนเก่าของฉัน" }])]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "use-in-sentence", file: "content/lessons/day-172.json", id: "d172-write-01" });
    expect(out[0].severity).toBeUndefined();
    expect(out[0].message).toContain("samples[0]");
    expect(out[0].message).toContain("visit");
  });

  it("refuses a sample the learner's own check would refuse: fewer than three words", () => {
    const out = run(172, [item(172, [{ en: "We visited.", th: "เราไปเยี่ยม" }])]);
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("3 words");
  });

  it("refuses the same sample twice", () => {
    const out = run(172, [item(172, [good, { ...good }])]);
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("same");
  });

  it(`warns (does not fail) when an item from day ${USE_IN_SENTENCE_SAMPLES_FROM_DAY} on has no samples: the bank's examples often miss the lesson's grammar point`, () => {
    const out = run(172, [item(172)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "use-in-sentence", severity: "warning", id: "d172-write-01" });
    expect(out[0].message).toContain("samples");
    expect(USE_IN_SENTENCE_SAMPLES_FROM_DAY).toBe(151);
  });

  it("an earlier lesson without samples is not warned about", () => {
    expect(run(40, [item(40)])).toEqual([]);
  });

  it("a word that is not in the bank is left to the reference check", () => {
    expect(run(172, [item(172, [good], "v-ghost")])).toEqual([]);
  });

  it("the same word in two use_in_sentence items of one lesson is an error", () => {
    const out = run(172, [item(172, [good]), item(172, [good], "v-visit", 2)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "d172-write-02" });
  });
});

describe("the samples are learner-visible model text: the text rules read them", () => {
  it("taught-words flags a word in a sample that has not been taught", () => {
    const out = checkTaughtWords(ctx(172, [item(172, [{ en: "We visited my old grandmother.", th: "เราไปเยี่ยมคุณยายของฉัน" }])]));
    expect(out.map((p) => p.message).join("\n")).toContain("grandmother");
    expect(out[0]).toMatchObject({ id: "d172-write-01" });
  });
  it("and is quiet when every word of the sample is taught", () => {
    expect(checkTaughtWords(ctx(172, [item(172, [good])]))).toEqual([]);
  });
  it("the grammar gates read a sample like any other model text: \"has\" before day 29 is flagged, from day 29 it is not", () => {
    const sample = [{ en: "My friend has visited us.", th: "เพื่อนของฉันมาเยี่ยมเราแล้ว" }];
    const early = checkGrammarNotYet(ctx(20, [item(20, sample)]));
    expect(early.some((p) => p.id === "d020-write-01" && /\bhas\b/.test(p.message))).toBe(true);
    expect(checkGrammarNotYet(ctx(172, [item(172, sample)])).filter((p) => /\bhas\b/.test(p.message))).toEqual([]);
  });
  it("without samples the grammar gates have nothing of the item to flag but its prompt", () => {
    expect(checkGrammarNotYet(ctx(20, [item(20)]))).toEqual([]);
  });
});
