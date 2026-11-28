// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkCastFixedFacts, FIXED_FACTS } from "./cast-fixed-facts";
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
