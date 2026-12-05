// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { TWO_FORM_ADJECTIVES, checkWrongComparative } from "./wrong-comparative";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const adj = (word: string, comparative: string, superlative: string) => vocabItem({ id: `v-${word}`, word, pos: "adjective", forms: { comparative, superlative } });
const bank = [adj("quiet", "quieter", "quietest"), adj("friendly", "friendlier", "friendliest"), adj("big", "bigger", "biggest"), adj("easy", "easier", "easiest"), adj("good", "better", "best"), adj("expensive", "more expensive", "most expensive"), adj("beautiful", "more beautiful", "most beautiful"), adj("nice", "nicer", "nicest")];
const say = (text: string): Exercise => ({ id: exId(93, "speak"), type: "repeat_after_me", instruction, text });
const run = (ex: Exercise) => checkWrongComparative(buildContext(data([lessonFile(93, [], [ex])], [vocabFile(bank)])));

describe("wrong-comparative (error): which adjectives take -er and which take more, from the bank table", () => {
  it("flags more + a short adjective, more + a comparative, -er on a long adjective, and the invented forms", () => {
    for (const [t, bad] of [["It is more big.", "more big"], ["It is more bigger than that.", "more bigger"], ["It is more easy.", "more easy"], ["It is more better.", "more better"], ["It is gooder.", "gooder"], ["It is badder.", "badder"], ["It is worser.", "worser"], ["It is expensiver.", "expensiver"], ["She is beautifuller.", "beautifuller"], ["It is more nicer.", "more nicer"], ["It is more good.", "more good"]] as const) {
      const out = run(say(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "wrong-comparative" });
      expect(out[0].message).toContain(bad);
    }
  });
  it("allows both forms for the two-form adjectives (quiet, friendly ...), and still flags more + the -er form", () => {
    for (const t of ["The library is more quiet than the cafe.", "She is more friendly than him.", "It is quieter than the cafe."]) expect(run(say(t)), t).toEqual([]);
    expect(run(say("It is more quieter than the cafe."))).toHaveLength(1);
    expect(TWO_FORM_ADJECTIVES).toEqual(expect.arrayContaining(["quiet", "friendly", "clever", "simple", "narrow", "polite"]));
    expect(run(say("It is more big."))).toHaveLength(1);
  });
  it("flags than written as that or then after a comparative", () => {
    for (const t of ["It is bigger that the dog.", "It is bigger then the dog.", "It is more expensive then the bag.", "It is better that the bag."]) {
      expect(run(say(t)), t).toHaveLength(1);
    }
  });
  it("is quiet for the right forms and for 'then' in another sentence", () => {
    for (const t of ["It is bigger than the dog.", "It is easier than that.", "It is more expensive than the bag.", "It is better than the bag.", "It is nicer.", "It is bigger. Then we go.", "It is more beautiful.", "More rice, please."]) expect(run(say(t)), t).toEqual([]);
  });
  it("reads every accepted answer", () => {
    const ex = { id: exId(93, "write", 3), type: "translate_th_en", instruction, th: "ก", accept: ["It is bigger than the dog", "It is more bigger than the dog"] } as Exercise;
    expect(run(ex)).toHaveLength(1);
  });
});

describe("wrong-comparative (week 47): more + a compound noun that starts with an adjective (free time) is a quantity, not a comparative", () => {
  const bank2 = [adj("free", "freer", "freest"), adj("big", "bigger", "biggest")];
  const run2 = (t: string) => checkWrongComparative(buildContext(data([lessonFile(324, [], [say(t)])], [vocabFile(bank2)])));
  it("is quiet on more free time and still flags more free on its own", () => {
    expect(run2("I wish I had more free time.")).toEqual([]);
    expect(checkWrongComparative(buildContext(data([lessonFile(328, [], [say("She drank more soft drinks than water.")])], [vocabFile([adj("soft", "softer", "softest")])])))).toEqual([]);
    expect(run2("I am more free on Sunday.")).toHaveLength(1);
    expect(run2("I want a more big house.")).toHaveLength(1);
  });
});
