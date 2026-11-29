// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkSpellWord, SPELL_WORD_MAX_PER_LESSON } from "./spell-word";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem, type WordSpec } from "./test-support";

const spell = (vocabId: string, n = 1, day = 40): Exercise => ({ id: exId(day, "vocab", n), type: "spell_word", instruction, vocabId });
const run = (words: WordSpec[], exercises: Exercise[]) => checkSpellWord(buildContext(data([lessonFile(40, words.map((w) => w.id), exercises)], [vocabFile(words.map(vocabItem))])));

describe("spell-word (which words can be a spell_word item)", () => {
  it("is quiet for a plain lower-case word, and for a two-word entry (spaces are graded, normalised)", () => {
    expect(run([{ id: "v-friend" }, { id: "v-ice-cream", word: "ice cream" }, { id: "v-post-office", word: "post office" }], [spell("v-friend"), spell("v-ice-cream", 2), spell("v-post-office", 3)])).toEqual([]);
  });

  it("refuses a headword with a capital letter: grading ignores case, so the capital that matters could never be checked", () => {
    const out = run([{ id: "v-monday", word: "Monday" }, { id: "v-thailand", word: "Thailand" }, { id: "v-i", word: "I" }], [spell("v-monday"), spell("v-thailand", 2)]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ rule: "spell-word", file: "content/lessons/day-040.json", id: "d040-vocab-01" });
    expect(out[0].severity).toBeUndefined();
    expect(out[0].message).toContain("Monday");
    expect(out[0].message).toContain("capital");
  });

  it("refuses a headword with anything but letters and single spaces (o'clock, T-shirt, a.m.): the learner cannot hear punctuation", () => {
    const out = run([{ id: "v-oclock", word: "o'clock" }, { id: "v-t-shirt", word: "t-shirt" }, { id: "v-am", word: "a.m." }], [spell("v-oclock"), spell("v-t-shirt", 2), spell("v-am", 3)]);
    expect(out.map((p) => p.id)).toEqual(["d040-vocab-01", "d040-vocab-02", "d040-vocab-03"]);
    expect(out.every((p) => p.severity === undefined && p.message.includes("letters"))).toBe(true);
  });

  it("refuses a word of fewer than three letters: with the no-voice hint (first letter + length) nothing would be left to spell", () => {
    const out = run([{ id: "v-go" }, { id: "v-cat" }], [spell("v-go"), spell("v-cat", 2)]);
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain('"go"');
  });

  it("a word that is not in the bank is left to the reference check (no second message here)", () => {
    expect(run([{ id: "v-friend" }], [spell("v-ghost")])).toEqual([]);
  });

  it(`warns (does not fail) when a lesson has more than ${SPELL_WORD_MAX_PER_LESSON} spell_word items`, () => {
    const words = ["v-friend", "v-school", "v-coffee", "v-yellow"].map((id) => ({ id }));
    expect(run(words, words.slice(0, 3).map((w, i) => spell(w.id, i + 1)))).toEqual([]);
    const out = run(words, words.map((w, i) => spell(w.id, i + 1)));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "spell-word", severity: "warning", file: "content/lessons/day-040.json" });
    expect(out[0].message).toContain("4");
    expect(SPELL_WORD_MAX_PER_LESSON).toBe(3);
  });

  it("the same word spelled twice in one lesson is an error", () => {
    const out = run([{ id: "v-friend" }], [spell("v-friend"), spell("v-friend", 2)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "d040-vocab-02" });
    expect(out[0].message).toContain("twice");
  });
});
