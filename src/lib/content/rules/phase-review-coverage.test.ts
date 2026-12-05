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
  it("phase 3: the review days 267-269 must use every phase-3 structure (151-270), not the phase-2 ones", () => {
    const at = (texts: string[]) => checkPhaseReviewCoverage(buildContext(data([review(267, texts), review(268, ["Hello."]), review(269, ["Hello."]), lessonFile(151, [], [say(151, "Hi.")])], [vocabFile([vocabItem({ id: "v-cat" }), ...["go", "cook", "swim", "heat", "melt", "stay", "call"].map((w) => vocabItem({ id: `v-${w}`, word: w, pos: "verb" }))])])));
    const out = at(["Hello."]);
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("phase 3");
    expect(out[0].file).toContain("day-269");
    for (const id of ["present-perfect", "past-continuous", "used-to", "zero-conditional", "first-conditional", "second-conditional", "passive-present", "passive-past", "relative-who-which-that", "modals-deduction"]) expect(out[0].message, id).toContain(id);
    for (const id of ["will", "should", "there-is-are"]) expect(out[0].message, id).not.toMatch(new RegExp(`[:,] ${id}(,|\\.)`));
    const better = at(["I have been to Chiang Mai. I was cooking when he called. I used to swim. If you heat ice, it melts. If it rains, I will stay at home. It might rain."]);
    const list = better[0].message.split("use no form of: ")[1].split(". The closing")[0].split(", ");
    for (const id of ["present-perfect", "past-continuous", "used-to", "zero-conditional", "first-conditional", "modals-deduction"]) expect(list, id).not.toContain(id);
  });
  it("phase 4: the review days 358-363 must use every phase-4 structure (271-365) that a gate can see", () => {
    const days = [358, 359, 360, 361, 362, 363];
    const at = (texts: string[]) => checkPhaseReviewCoverage(buildContext(data([review(358, texts), ...days.slice(1).map((d) => review(d, ["Hello."])), lessonFile(271, [], [say(271, "Hi.")])], [vocabFile([vocabItem({ id: "v-cat" }), ...["go", "cook", "leave", "learn", "rain", "stay", "call"].map((w) => vocabItem({ id: `v-${w}`, word: w, pos: "verb", forms: w === "go" ? { past: "went", pastParticiple: "gone" } : w === "leave" ? { past: "left", pastParticiple: "left" } : undefined }))])])));
    const out = at(["Hello."]);
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("phase 4");
    expect(out[0].message).toContain("358, 359, 360, 361, 362, 363");
    expect(out[0].file).toContain("day-363");
    for (const id of ["there-was-will-be", "past-perfect", "present-perfect-continuous", "reported-statements", "although-however", "third-conditional", "should-have", "wish", "question-tags"]) expect(out[0].message, id).toContain(id);
    for (const id of ["present-perfect", "used-to", "will"]) expect(out[0].message, id).not.toMatch(new RegExp(`[:,] ${id}(,|\\.)`));
    const better = at(["There was a storm. The bus had left before we arrived. I have been learning English for a year. Although it was late, we went out. I wish I could stay. You should have called. It is cold, isn't it?"]);
    const list = better[0].message.split("use no form of: ")[1].split(". The closing")[0].split(", ");
    for (const id of ["there-was-will-be", "past-perfect", "present-perfect-continuous", "although-however", "wish", "should-have", "question-tags"]) expect(list, id).not.toContain(id);
  });
});
