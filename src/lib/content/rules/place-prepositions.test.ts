// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkPlacePrepositions } from "./place-prepositions";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const say = (text: string): Exercise => ({ id: exId(141, "speak"), type: "repeat_after_me", instruction, text });
const run = (text: string) => checkPlacePrepositions(buildContext(data([lessonFile(141, [], [say(text)])], [vocabFile([vocabItem({ id: "v-cat" })])])));

describe("place-prepositions (error): in front OF, next TO, no 'of' after the others", () => {
  it("flags the classic mistakes", () => {
    for (const t of ["The cafe is in front the bank.", "The cafe is in front from the bank.", "The cafe is next the bank.", "The bank is next a shop.", "The cafe is opposite of the bank.", "The cafe is near of the bank.", "The bank is behind of the hospital.", "The bank is between of the cafe and the shop.", "It is near from the bank.", "The bridge is over of the river."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "place-prepositions" });
    }
  });
  it("is quiet for the right forms and the older patterns", () => {
    for (const t of ["The cafe is in front of the bank.", "The cafe is next to the bank.", "The cafe is opposite the bank.", "The cafe is across the street from the bank.", "The cafe is across from the bank.", "Turn left at the bank.", "The bank is on the left.", "The bank is between the hospital and the shop.", "The station is east of the market.", "The next bank is far.", "Next week I go to the bank.", "It is far from the bank.", "The opposite of big is small.", "Go in the front door.", "The bank is next door.", "The bank is next ___ the shop.", "The cafe is in front ___ the bank."]) expect(run(t), t).toEqual([]);
  });
});
