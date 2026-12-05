// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkAFewThai } from "./a-few-thai";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const tr = (th: string, accept: string[]): Exercise => ({ id: exId(184, "write", 3), type: "translate_th_en", instruction, th, accept });
const note = (en: string, th: string): Exercise => ({ id: exId(184, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ข", examples: [{ en, th }], structures: ["x"] });
const read = (en: string, th: string): Exercise => ({ id: exId(188, "read"), type: "read_passage", instruction, text: "A few fans complain.", questions: [{ question: { en, th }, choices: ["a", "b"], answer: 0 }] });
const run = (exs: Exercise[], bank = [vocabItem({ id: "v-few", word: "few", th: "ไม่กี่ (มี a ข้างหน้า = มีอยู่บ้าง)" })]) => checkAFewThai(buildContext(data([lessonFile(184, [], exs)], [vocabFile(bank)])));

describe("a-few-thai (warning): ไม่กี่ reads as 'few / not many', so it must not be the Thai of 'a few'", () => {
  it("warns on a translate prompt, a card example and a question whose English has 'a few'", () => {
    for (const ex of [tr("ฉันมีเพื่อนอยู่ไม่กี่คน", ["I have some friends", "I have a few friends"]), note("I have a few friends.", "ฉันมีเพื่อนอยู่ไม่กี่คน"), read("Why do a few fans complain?", "ทำไมแฟน ๆ ไม่กี่คนบ่น")]) {
      const out = run([ex]);
      expect(out, ex.id).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "a-few-thai", severity: "warning", id: ex.id });
    }
  });
  it("warns on the lesson title and on a bank example", () => {
    const f = lessonFile(184, [], [tr("ก", ["Ok"])]);
    const titled = { ...f, lesson: { ...f.lesson, title: { en: "A few friends, a little time", th: "เพื่อนอยู่ไม่กี่คน เวลาอยู่นิดหน่อย" } } };
    expect(checkAFewThai(buildContext(data([titled], [vocabFile([])])))).toMatchObject([{ rule: "a-few-thai", severity: "warning", file: "content/lessons/day-184.json" }]);
    const out = run([], [vocabItem({ id: "v-few", word: "few", th: "ไม่กี่ (มี a ข้างหน้า = มีอยู่บ้าง)", examples: ["I have a few friends."] }), vocabItem({ id: "v-toy", word: "toy", examples: ["Leo has a toy."] })].map((v) => ({ ...v, examples: v.examples.map((e) => ({ ...e, th: "ฉันมีของอยู่ไม่กี่ชิ้น" })) })));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "a-few-thai", severity: "warning", id: "v-few" });
  });
  it("is quiet for สองสาม, for ไม่กี่ with another English (few, not many, a handful of), and for the gloss of the word few", () => {
    expect(run([tr("ฉันมีเพื่อนอยู่สองสามคน", ["I have a few friends"]), note("I have a few friends.", "ฉันมีเพื่อนสองสามคน")])).toEqual([]);
    expect(run([tr("คนมาไม่กี่คน", ["A handful of people came", "Not many people came", "Few people came"])])).toEqual([]);
    expect(run([])).toEqual([]);
  });
});
