// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise, Lesson } from "../schema";
import { buildContext } from "./context";
import { checkReviewDictation } from "./review-dictation";
import { data, exId, instruction, lessonFile, vocabFile } from "./test-support";

const say = (day: number): Exercise => ({ id: exId(day, "pron"), type: "repeat_after_me", instruction, text: "Hello." });
const spell = (day: number): Exercise => ({ id: exId(day, "vocab"), type: "spell_word", instruction, vocabId: "v-hello" });
const dictation = (day: number): Exercise => ({ id: exId(day, "listen"), type: "dictation", instruction, audioText: "Hello." });
const lesson = (day: number, type: Lesson["type"], exercises: Exercise[]) => {
  const f = lessonFile(day, [], exercises);
  return { ...f, lesson: { ...f.lesson, type, phase: day > 150 ? 3 : 2 } };
};
const run = (day: number, type: Lesson["type"], exercises: Exercise[]) => checkReviewDictation(buildContext(data([lesson(day, type, exercises)], [vocabFile([])])));

describe("review-dictation (warning): a review or challenge day after day 150 has a dictation", () => {
  it("warns on a review day and on a challenge day with no dictation (PR #91: days 181 and 188 lost theirs to spell_word)", () => {
    for (const type of ["review", "challenge"] as const) {
      const out = run(181, type, [say(181), spell(181)]);
      expect(out, type).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "review-dictation", severity: "warning", file: "content/lessons/day-181.json" });
      expect(out[0].id).toBeUndefined();
    }
  });
  it("is quiet with a dictation, on an ordinary lesson, and up to day 150", () => {
    expect(run(181, "review", [say(181), dictation(181)])).toEqual([]);
    expect(run(183, "lesson", [say(183)])).toEqual([]);
    expect(run(150, "challenge", [say(150)])).toEqual([]);
    expect(run(146, "review", [say(146)])).toEqual([]);
  });
});
