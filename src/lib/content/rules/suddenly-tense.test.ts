// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkSuddenlyTense } from "./suddenly-tense";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const bank = ["rain", "stop", "come", "speak"].map((w) => vocabItem({ id: `v-${w}`, word: w, pos: "verb" }));
const say = (text: string): Exercise => ({ id: exId(148, "speak"), type: "repeat_after_me", instruction, text });
const run = (text: string) => checkSuddenlyTense(buildContext(data([lessonFile(148, [], [say(text)])], [vocabFile(bank)])));

describe("suddenly-tense (warning): suddenly tells what happened, so the verb is in the past", () => {
  it("warns for suddenly + a present simple verb", () => {
    for (const t of ["Suddenly it is quiet.", "Suddenly the bus comes.", "Suddenly I am happy.", "Leo suddenly speaks.", "Suddenly the rain stops.", "Suddenly we are at home."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "suddenly-tense", severity: "warning" });
    }
  });
  it("is quiet for the past, for going to / will, and for suddenly after the verb", () => {
    for (const t of ["Suddenly it started to rain.", "Suddenly the bus came.", "Suddenly it was quiet.", "Suddenly Leo stopped.", "Suddenly it will rain.", "The bus stopped suddenly.", "Suddenly it is going to rain.", "Suddenly I had to stop."]) expect(run(t), t).toEqual([]);
  });
});
