// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkModalBase } from "./modal-base";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const verbs = ["swim", "go", "cook"].map((w) => vocabItem({ id: `v-${w}`, word: w, pos: "verb", forms: w === "go" ? { past: "went" } : undefined }));
const say = (text: string): Exercise => ({ id: exId(85, "speak"), type: "repeat_after_me", instruction, text });
const run = (ex: Exercise) => checkModalBase(buildContext(data([lessonFile(85, [], [ex])], [vocabFile(verbs)])));

describe("modal-base (error): after can / can't / could the verb is the base form", () => {
  it("flags can + to / -s / -ed / -ing / an irregular past, with or without a subject in between", () => {
    for (const t of ["I can to swim.", "She can swims.", "Can she swims?", "I can swimming.", "He can't went.", "We can cooked.", "She cannot cooks.", "Could you cooks?", "Leo can goes.", "She can also swims.", "I can't really to go.", "He can never cooked.", "I will went home.", "She will goes.", "We will to go.", "He won't went.", "I won't can swim.", "You will can go.", "Will she goes?"]) {
      const out = run(say(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "modal-base" });
    }
  });
  it("is quiet for the base form, short answers and a following sentence", () => {
    for (const t of ["I can swim.", "She can't cook.", "Can he go?", "Yes, I can. We cooked.", "Leo can swim and Rose can cook.", "Can I have the menu?", "No, I can't. She swims every day.", "I will swim.", "She won't go.", "Will you swim?", "Yes, I will. We will cook.", "I'll go."]) expect(run(say(t)), t).toEqual([]);
  });
  it("reads every accepted answer", () => {
    const ex = { id: exId(85, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["I can swim", "I can swims"] } as Exercise;
    expect(run(ex)).toHaveLength(1);
  });
});
