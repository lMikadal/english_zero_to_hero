// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkWrongPastForm } from "./wrong-past-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const verbs = [
  vocabItem({ id: "v-go", word: "go", pos: "verb", forms: { past: "went", pastParticiple: "gone" } }),
  vocabItem({ id: "v-eat", word: "eat", pos: "verb", forms: { past: "ate", pastParticiple: "eaten" } }),
  vocabItem({ id: "v-buy", word: "buy", pos: "verb", forms: { past: "bought" } }),
  vocabItem({ id: "v-walk", word: "walk", pos: "verb" }),
];
const say = (text: string): Exercise => ({ id: exId(79, "speak"), type: "repeat_after_me", instruction, text });
const run = (ex: Exercise, items = verbs) => checkWrongPastForm(buildContext(data([lessonFile(79, [], [ex])], [vocabFile(items)])));

describe("wrong-past-form (error): a regular -ed form of a verb that has an irregular past", () => {
  it("flags goed, eated, buyed, gone-less forms such as 'goes' are fine", () => {
    for (const [t, w] of [["We goed home.", "goed"], ["I eated rice.", "eated"], ["She buyed a bag.", "buyed"], ["He haved a cat.", "haved"]] as const) {
      const out = run(say(t), [...verbs, vocabItem({ id: "v-have", word: "have", pos: "verb", forms: { past: "had" } })]);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "wrong-past-form", id: "d079-speak-01" });
      expect(out[0].message).toContain(w);
    }
  });
  it("is quiet for the right forms and for regular verbs", () => {
    expect(run(say("We went home. I ate rice. She bought a bag. We walked."))).toEqual([]);
  });
  it("reads every accepted answer too (a wrong form there would mark a wrong answer right)", () => {
    const ex = { id: exId(79, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["We went home", "We goed home"] } as Exercise;
    expect(run(ex)).toHaveLength(1);
  });
  it("is an error when the bank lists no irregular past for a verb of the irregular list", () => {
    const out = run(say("Hello."), [vocabItem({ id: "v-go", word: "go", pos: "verb" })]);
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("went");
  });
  it("knows the heads of the phrasal verbs of week 37 (put, get, throw, break, know): putted on, getted up, throwed away, breaked down, knowed", () => {
    const more = [...verbs, vocabItem({ id: "v-put", word: "put", pos: "verb", forms: { past: "put" } }), vocabItem({ id: "v-break", word: "break", pos: "verb", forms: { past: "broke" } }), vocabItem({ id: "v-know", word: "know", pos: "verb", forms: { past: "knew" } })];
    for (const [t, w] of [["Leo putted on his coat.", "putted"], ["I getted up at six.", "getted"], ["Rose throwed it away.", "throwed"], ["The car breaked down.", "breaked"], ["I knowed it.", "knowed"]] as const) {
      const out = run(say(t), more);
      expect(out, t).toHaveLength(1);
      expect(out[0].message).toContain(w);
    }
    expect(run(say("Leo put on his coat. I got up at six. The car broke down. Leo picked it up."), more)).toEqual([]);
  });
});
