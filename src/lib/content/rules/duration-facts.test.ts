// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkDurationFacts, DURATION_FACTS } from "./duration-facts";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const say = (text: string): Exercise => ({ id: exId(162, "speak"), type: "repeat_after_me", instruction, text });
const run = (text: string) => checkDurationFacts(buildContext(data([lessonFile(162, [], [say(text)])], [vocabFile([vocabItem({ id: "v-cat" })])])));

describe("duration-facts (warning): how long the cast has done something is a fixed fact (days 162-175)", () => {
  it("lists the table in one place", () => {
    expect(DURATION_FACTS.map((f) => `${f.who} ${f.years}`)).toEqual(["Dan 8", "Rose 6", "Nan 12", "Mali 30", "Leo 3", "Ray 10", "Dan and Rose 10"]);
  });
  it("warns when the number of years differs", () => {
    for (const t of ["Dan has worked at the hospital for five years.", "Rose has taught English for ten years.", "Nan has taught for six years.", "Mali has painted for fifty years.", "Leo has played football for six years.", "Ray retired five years ago.", "Dan and Rose married five years ago.", "Dan and Rose got married twenty years ago.", "Rose has taught English for 12 years."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "duration-facts", severity: "warning" });
    }
  });
  it("is quiet for the right number, other verbs, other people and since", () => {
    for (const t of ["Dan has worked at the hospital for eight years.", "Rose has taught English for six years.", "Nan has taught for twelve years.", "Mali has painted for thirty years.", "Leo has played football for three years.", "Ray retired ten years ago.", "Dan and Rose married ten years ago.", "Dan has driven the blue car for five years.", "Dan has swum every Sunday for five years.", "Tom has worked here for five years.", "Rose has spoken English for many years.", "Leo has played football since he was six.", "Dan has worked at the hospital for a long time."]) expect(run(t), t).toEqual([]);
  });
});
