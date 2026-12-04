// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkCardPlanningNote, checkModelLength, wordCount } from "./model-length";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const ctxOf = (exs: Exercise[]) => buildContext(data([lessonFile(294, [], exs)], [vocabFile([vocabItem({ id: "v-cat" })])]));
const passage = (text: string, n = 1): Exercise => ({ id: exId(294, "read", n), type: "read_passage", instruction, text, questions: [{ question: { en: "Q?", th: "คำถาม" }, choices: ["a", "b"], answer: 0 }] });
const write = (prompt: string): Exercise => ({ id: exId(294, "write"), type: "free_write", instruction, prompt, minWords: 40 });
const words = (n: number) => Array.from({ length: n }, () => "word").join(" ") + ".";

describe("model-length (warning): a model text outside the word range its free_write asks for", () => {
  it("counts words", () => expect(wordCount("Mum, Nan called at three. She couldn't come.")).toBe(8));
  it("warns when a read_passage of the lesson is longer or shorter than the range in the prompt", () => {
    expect(tags(checkModelLength(ctxOf([passage(words(53)), write("Write a note (40-50 words) to pass on the message.")])))).toEqual(["model-length:warning"]);
    expect(tags(checkModelLength(ctxOf([passage(words(30)), write("Write a note of 40–50 words.")])))).toEqual(["model-length:warning"]);
  });
  it("is quiet inside the range and when the prompt names no range", () => {
    expect(tags(checkModelLength(ctxOf([passage(words(50)), write("Write a note (40-50 words).")])))).toEqual([]);
    expect(tags(checkModelLength(ctxOf([passage(words(120)), write("Write five sentences about your week.")])))).toEqual([]);
  });
});

describe("card-planning-note (warning): writer's bookkeeping in the Thai body of a card or an idiom box", () => {
  const card = (bodyTh: string, structures: string[] = ["idiom"]): Exercise => ({ id: exId(294, "read", 2), type: "grammar_note", instruction, titleTh: "สำนวน", bodyTh, examples: [{ en: "We will hit the road at five.", th: "ก" }], structures, table: [["สำนวน", "ความหมาย"], ["hit the road", "ออกเดินทาง"]] });
  it("warns on ค้างจาก and สัปดาห์ + a number", () => {
    expect(tags(checkCardPlanningNote(ctxOf([card("สองสำนวนนี้ค้างจากสัปดาห์ 40 ใช้บ่อยเวลาเดินทาง")])))).toEqual(["card-planning-note:warning"]);
    expect(tags(checkCardPlanningNote(ctxOf([card("ทบทวนเรื่องของสัปดาห์ 23")])))).toEqual(["card-planning-note:warning"]);
  });
  it("is quiet on an ordinary body", () => {
    expect(tags(checkCardPlanningNote(ctxOf([card("สองสำนวนนี้ใช้บ่อยเวลาเดินทาง เป็นภาษาพูดแบบเป็นกันเอง")])))).toEqual([]);
    expect(tags(checkCardPlanningNote(ctxOf([card("ใช้ทุกสัปดาห์ได้")])))).toEqual([]);
  });
});
