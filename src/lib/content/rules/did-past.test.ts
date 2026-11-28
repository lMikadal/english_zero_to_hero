// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkDidPast } from "./did-past";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const verbs = [
  vocabItem({ id: "v-go", word: "go", pos: "verb", forms: { past: "went" } }),
  vocabItem({ id: "v-eat", word: "eat", pos: "verb", forms: { past: "ate" } }),
  vocabItem({ id: "v-visit", word: "visit", pos: "verb" }),
];
const say = (text: string): Exercise => ({ id: exId(79, "speak"), type: "repeat_after_me", instruction, text });
const run = (ex: Exercise) => checkDidPast(buildContext(data([lessonFile(79, [], [ex])], [vocabFile(verbs)])));

describe("did-past (error): after did / didn't the verb stays in the base form", () => {
  it("flags did / didn't + a past form, with or without a subject in between", () => {
    for (const t of ["Did you went home?", "I didn't went home.", "What did Leo ate?", "Did she visited Mali?", "We did not ate rice.", "When did you went?"]) {
      const out = run(say(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "did-past" });
    }
  });
  it("is quiet for the base form, a short answer, and a past verb in the next sentence", () => {
    for (const t of ["Did you go home?", "I didn't go home.", "What did Leo eat?", "Yes, I did. We went home.", "Why did you stay? Because I was sick.", "I did not eat. We visited Mali."]) expect(run(say(t)), t).toEqual([]);
  });
  it("reads every accepted answer", () => {
    const ex = { id: exId(79, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["Did you go", "Did you went"] } as Exercise;
    expect(run(ex)).toHaveLength(1);
  });
});
