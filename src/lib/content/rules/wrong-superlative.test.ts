// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkMissingTheSuperlative, checkSuperlativeGroup, checkWrongSuperlative } from "./wrong-superlative";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const adj = (word: string, comparative: string, superlative: string) => vocabItem({ id: `v-${word}`, word, pos: "adjective", forms: { comparative, superlative } });
const bank = [adj("big", "bigger", "biggest"), adj("tall", "taller", "tallest"), adj("good", "better", "best"), adj("bad", "worse", "worst"), adj("expensive", "more expensive", "most expensive"), adj("beautiful", "more beautiful", "most beautiful"), adj("clever", "cleverer", "cleverest"), adj("nice", "nicer", "nicest"), adj("old", "older", "oldest"), adj("strong", "stronger", "strongest"), vocabItem({ id: "v-people", word: "people" })];
const say = (text: string): Exercise => ({ id: exId(106, "speak"), type: "repeat_after_me", instruction, text });
const ctx = (ex: Exercise) => buildContext(data([lessonFile(106, [], [ex])], [vocabFile(bank)]));

describe("wrong-superlative (error)", () => {
  it("flags most + a short adjective, most + a superlative, -est on a long adjective and the invented forms", () => {
    for (const [t, bad] of [["It is the most big dog.", "most big"], ["It is the most biggest dog.", "most biggest"], ["It is the most best.", "most best"], ["It is the goodest.", "goodest"], ["It is the baddest.", "baddest"], ["It is the worstest.", "worstest"], ["It is the expensivest bag.", "expensivest"], ["She is the beautifulest girl.", "beautifulest"], ["It is the most good.", "most good"], ["It is the most bad.", "most bad"], ["It is the most nicest.", "most nicest"]] as const) {
      const out = checkWrongSuperlative(ctx(say(t)));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "wrong-superlative" });
      expect(out[0].message).toContain(bad);
    }
  });
  it("allows both forms of the two-form adjectives (clever) and the legal uses of most", () => {
    for (const t of ["She is the cleverest girl.", "She is the most clever girl.", "Most people are kind.", "Most of the bags are big.", "It costs ten baht at most.", "It is the most expensive bag.", "It is the biggest dog.", "It is the best.", "It is the worst."]) expect(checkWrongSuperlative(ctx(say(t))), t).toEqual([]);
  });
  it("reads every accepted answer", () => {
    const ex = { id: exId(106, "write", 3), type: "translate_th_en", instruction, th: "ก", accept: ["It is the biggest", "It is the most big"] } as Exercise;
    expect(checkWrongSuperlative(ctx(ex))).toHaveLength(1);
  });
});

describe("missing-the-superlative (warning): a superlative takes the / a possessive", () => {
  it("warns for 'He is tallest boy' and 'This is most expensive bag'", () => {
    for (const t of ["He is tallest boy.", "This is most expensive bag.", "It is best idea."]) {
      const out = checkMissingTheSuperlative(ctx(say(t)));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "missing-the-superlative", severity: "warning" });
    }
  });
  it("is quiet with the / my / his / a name's, and for the adverb use at the end ('I like it best')", () => {
    for (const t of ["He is the tallest boy.", "She is my best friend.", "Leo's best friend is Nan.", "My mother's best friend is Mali.", "The boy's tallest brother is Leo.", "This is the most expensive bag.", "I like it best.", "Who is tallest?", "He is one of the biggest."]) expect(checkMissingTheSuperlative(ctx(say(t))), t).toEqual([]);
  });
});

describe("superlative-group (warning): in + a place or group, of + a number", () => {
  it("warns for 'of the class / family / world / town' and 'in the three / two'", () => {
    for (const t of ["Ray is the oldest of the family.", "It is the biggest of the town.", "She is the best of the world.", "Dan is the strongest in the three.", "He is the tallest in the two."]) {
      const out = checkSuperlativeGroup(ctx(say(t)));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "superlative-group", severity: "warning" });
    }
  });
  it("is quiet for in the family and of the three, and without a superlative", () => {
    for (const t of ["Ray is the oldest in the family.", "Dan is the strongest of the three.", "It is the biggest in the world.", "He is the tallest of the four.", "The cat is in the family car.", "He is one of the three."]) expect(checkSuperlativeGroup(ctx(say(t))), t).toEqual([]);
  });
});
