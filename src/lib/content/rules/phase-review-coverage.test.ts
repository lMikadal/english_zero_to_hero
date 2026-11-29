// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkPhaseReviewCoverage } from "./phase-review-coverage";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const say = (day: number, text: string, n = 1): Exercise => ({ id: exId(day, "speak", n), type: "repeat_after_me", instruction, text });
const review = (day: number, texts: string[]) => { const f = lessonFile(day, [], texts.map((t, i) => say(day, t, i + 1))); f.lesson.type = "review"; return f; };
const run = (t148: string[], t149: string[] = ["Hello."], extra = [lessonFile(60, [], [say(60, "Hi.")])]) => checkPhaseReviewCoverage(buildContext(data([review(148, t148), review(149, t149), ...extra], [vocabFile([vocabItem({ id: "v-cat" }), vocabItem({ id: "v-go", word: "go", pos: "verb" })])])));

describe("phase-review-coverage (warning): the closing review days of phase 2 use every taught grammar form", () => {
  it("lists the structures that no item of days 148-149 uses", () => {
    const out = run(["Hello."]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "phase-review-coverage", severity: "warning" });
    for (const id of ["will", "should", "must", "would-like", "there-is-are", "some-any", "which-whose", "can-ability", "past-be", "prepositions-place"]) expect(out[0].message, id).toContain(id);
  });
  it("is satisfied structure by structure (days 148 and 149 together)", () => {
    const out = run(["I will go. You should rest. You must stop. I would like tea.", "There is tea. Is there any tea? Which bag? Whose bag? I can go. It was big. The cafe is across the street. Go straight."]);
    expect(out).toHaveLength(1);
    const list = out[0].message.split("use no form of: ")[1].split(". The closing")[0].split(", ");
    for (const id of ["will", "should", "must", "would-like", "there-is-are", "some-any", "which-whose", "can-ability", "past-be", "prepositions-place", "directions"]) expect(list, id).not.toContain(id);
    expect(list).toContain("past-did");
  });
  it("only reads the closing review days: nothing to say for a data set without days 148-149", () => {
    expect(checkPhaseReviewCoverage(buildContext(data([lessonFile(60, [], [say(60, "Hi.")])], [vocabFile([vocabItem({ id: "v-cat" })])])))).toEqual([]);
  });
});
