// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkCastFixedFacts, FIXED_AGES, FIXED_DREAMS, FIXED_FACTS, FIXED_HOMES, FIXED_NEVER } from "./cast-fixed-facts";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const say = (text: string): Exercise => ({ id: exId(78, "speak"), type: "repeat_after_me", instruction, text });
const run = (text: string) => checkCastFixedFacts(buildContext(data([lessonFile(78, [], [say(text)])], [vocabFile([vocabItem({ id: "v-cat" })])])));

describe("cast-fixed-facts (warning): Dan drinks coffee, Rose drinks tea", () => {
  it("lists the facts in one table", () => {
    expect(FIXED_FACTS.map((f) => f.who)).toEqual(["Dan", "Rose"]);
  });
  it("warns for Dan with tea and Rose with coffee (any tense of drink / have)", () => {
    for (const t of ["Dan drank tea.", "Dan drinks tea in the morning.", "Rose drinks coffee.", "Rose had a coffee.", "Dan has tea with sugar."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
    }
  });
  it("is quiet for the right fact, a negative, a question, a sentence with two names and other people", () => {
    for (const t of ["Dan drank coffee.", "Rose drank tea.", "Rose never drinks coffee.", "Rose doesn't drink coffee.", "Do you like coffee, Rose?", "Dan and Rose drank tea.", "Nan drank coffee.", "Leo drinks tea."]) expect(run(t), t).toEqual([]);
  });
});

describe("cast-fixed-facts: homes (Nan lives in a house, not an apartment)", () => {
  it("lists the homes the lessons state", () => {
    expect(FIXED_HOMES.map((h) => h.who).sort()).toEqual(["Leo", "Mali", "Nan", "Rose"]);
  });
  it("warns when one of them has or lives in an apartment / a flat", () => {
    for (const t of ["Nan has an apartment in Bangkok.", "Nan lives in an apartment.", "Nan's apartment has a balcony.", "Mali has a flat.", "Rose lives in a small flat in Bangkok."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
    }
  });
  it("is quiet for the cousin's apartment, for houses and for other people", () => {
    for (const t of ["Leo's cousin has an apartment in Bangkok.", "Nan lives in a small house.", "Nan visited the apartment.", "Dan has an apartment.", "Tom lives in an apartment."]) expect(run(t), t).toEqual([]);
  });
});

describe("cast-fixed-facts: dreams (Leo wants to be a pilot, his cousin a nurse) and vocab examples", () => {
  it("lists them", () => expect(FIXED_DREAMS.map((d) => d.who)).toEqual(["Leo", "Leo's cousin"]));
  it("warns for another job", () => {
    for (const t of ["Leo wants to be a nurse.", "Leo's cousin wants to be a singer.", "Leo wants to be a doctor."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
    }
  });
  it("is quiet for the right jobs and other people", () => {
    for (const t of ["Leo wants to be a pilot.", "Leo's cousin wants to be a nurse.", "Nan wants to be a singer.", "Leo wants to be a pilot and Leo's cousin wants to be a nurse."]) expect(run(t), t).toEqual([]);
  });
  it("reads the examples of a vocab entry too", () => {
    const item = { ...vocabItem({ id: "v-singer", word: "singer", examples: ["Leo's cousin wants to be a singer."] }) };
    const out = checkCastFixedFacts(buildContext(data([lessonFile(103, ["v-singer"], [say("Hello.")])], [vocabFile([item])])));
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe("v-singer");
  });
});

describe("cast-fixed-facts: never facts (Dan never cooks, Leo eats no vegetables, Nan eats no meat) and ages", () => {
  it("lists the tables", () => {
    expect(FIXED_NEVER.map((n) => `${n.who} ${n.what}`)).toEqual(["Dan cooking", "Leo vegetables", "Nan meat"]);
    expect(Object.fromEntries(FIXED_AGES.map((a) => [a.who, a.age]))).toEqual({ Ray: 70, Mali: 60, Nan: 40, Rose: 30, Dan: 32, Leo: 9 });
  });
  it("warns when Dan cooks, Leo eats vegetables or Nan eats meat", () => {
    for (const t of ["Dan cooks dinner.", "Dan cooked rice.", "Dan offers to cook.", "Dan will cook tomorrow.", "Leo likes vegetables.", "Leo ate a salad.", "Nan eats chicken.", "Nan ordered meat."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
    }
  });
  it("is quiet for the negative, a question, other people and two names", () => {
    for (const t of ["Dan doesn't cook.", "Dan never cooks.", "Does Dan cook?", "Rose cooks dinner.", "Leo doesn't like vegetables.", "Nan doesn't eat meat.", "Nan eats rice and vegetables.", "Dan and Rose cooked.", "Rose offers to cook."]) expect(run(t), t).toEqual([]);
  });
  it("warns for a wrong age, also in 'Rose and Dan are thirty', and is quiet for the right ages", () => {
    for (const t of ["Rose and Dan are thirty.", "Dan is thirty.", "Leo is ten.", "Nan is thirty-five.", "Ray is sixty years old."]) expect(run(t), t).toHaveLength(1);
    for (const t of ["Rose is thirty.", "Dan is thirty-two.", "Rose is thirty and Dan is thirty-two.", "Ray is seventy.", "Leo is nine years old.", "Nan is forty.", "Mali is sixty."]) expect(run(t), t).toEqual([]);
  });
});
