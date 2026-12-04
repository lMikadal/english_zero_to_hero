// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkDeductionForm, checkMaybeForm } from "./deduction-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const bank = [vocabItem({ id: "v-tired", word: "tired", pos: "adjective" }), vocabItem({ id: "v-late", word: "late", pos: "adjective" }), vocabItem({ id: "v-cat", word: "cat" })];
const say = (text: string): Exercise => ({ id: exId(260, "speak"), type: "repeat_after_me", instruction, text });
const run = (fn: typeof checkDeductionForm, ex: Exercise) => fn(buildContext(data([lessonFile(260, [], [ex])], [vocabFile(bank)])));

describe("deduction-form (warning): mustn't be is a rule, not a deduction: a deduction that something is not true is can't be", () => {
  it("flags mustn't be / must not be + a state, a noun phrase or a name", () => {
    for (const t of ["He mustn't be at home.", "That must not be true.", "It mustn't be the cat.", "She mustn't be tired.", "It mustn't be Rose."]) {
      const out = run(checkDeductionForm, say(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "deduction-form", severity: "warning" });
      expect(out[0].message).toContain("can't be");
    }
  });
  it("is quiet for rules with mustn't and for can't be", () => {
    for (const t of ["You mustn't be late.", "You mustn't be noisy in the library.", "He can't be at home.", "That can't be true.", "You mustn't run."]) expect(run(checkDeductionForm, say(t)), t).toEqual([]);
  });
  it("reads every accepted answer", () => {
    const ex = { id: exId(260, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["He can't be at home", "He mustn't be at home"] } as Exercise;
    expect(run(checkDeductionForm, ex)).toHaveLength(1);
  });
});

describe("maybe-form (error): maybe is an adverb (Maybe he is tired), may be is a verb (He may be tired)", () => {
  it("flags a subject + maybe + a state / noun phrase, and May be + a subject at the start", () => {
    for (const t of ["He maybe tired.", "It maybe the cat.", "May be he is at home.", "Leo maybe at school.", "They maybe late."]) {
      const out = run(checkMaybeForm, say(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "maybe-form" });
      expect(out[0].severity).toBeUndefined();
    }
  });
  it("is quiet for Maybe at the start, may be as a verb and the month May", () => {
    for (const t of ["Maybe he is tired.", "He may be tired.", "It may be the cat.", "Maybe.", "My birthday is in May.", "In May, be careful in the sun.", "Maybe Leo is at school."]) expect(run(checkMaybeForm, say(t)), t).toEqual([]);
  });
});
