// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise, Lesson } from "../schema";
import { buildContext } from "./context";
import { checkCardPlanningNote, checkModelLength, wordCount } from "./model-length";
import { cpOf, ctxOf as cpCtxOf } from "./checkpoint-test-support";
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

describe("card-planning-note (warning): a week number in learner-facing titles, objectives, section titles, instructions and cards", () => {
  const withLesson = (edit: (l: Lesson) => Lesson) => {
    const f = lessonFile(294, [], [passage("Hello.")]);
    return buildContext(data([{ ...f, lesson: edit(f.lesson) }], [vocabFile([vocabItem({ id: "v-cat" })])]));
  };
  const bi = (en: string, th: string) => ({ en, th });
  it("warns on a week number in the lesson title (en or th), an objective and a section title", () => {
    expect(tags(checkCardPlanningNote(withLesson((l) => ({ ...l, title: bi("Week 3 review: family", "ทบทวน: ครอบครัว") }))))).toEqual(["card-planning-note:warning"]);
    expect(tags(checkCardPlanningNote(withLesson((l) => ({ ...l, title: bi("Review: family", "ทบทวนสัปดาห์ที่ 3: ครอบครัว") }))))).toEqual(["card-planning-note:warning"]);
    expect(tags(checkCardPlanningNote(withLesson((l) => ({ ...l, objectives: [bi("Use the words of week 41", "ใช้คำของสัปดาห์ 41")] }))))).toEqual(["card-planning-note:warning"]);
    expect(tags(checkCardPlanningNote(withLesson((l) => ({ ...l, sections: l.sections.map((s) => ({ ...s, title: bi("Listen", "ฟังเรื่องสัปดาห์ 2") })) }))))).toEqual(["card-planning-note:warning"]);
  });
  it("warns on a week number in an instruction and in a card title", () => {
    expect(tags(checkCardPlanningNote(ctxOf([{ ...passage("Hello."), instruction: { th: "อ่านเรื่องของสัปดาห์ที่ 12" } }])))).toEqual(["card-planning-note:warning"]);
    const card: Exercise = { id: exId(294, "read", 2), type: "grammar_note", instruction, titleTh: "สรุปสัปดาห์ 5", bodyTh: "ใช้ will พูดถึงอนาคต", examples: [{ en: "I will go.", th: "ก" }], structures: ["will"] };
    expect(tags(checkCardPlanningNote(ctxOf([card])))).toEqual(["card-planning-note:warning"]);
  });
  it("reads checkpoints: the title", () => {
    const cp = cpOf([]);
    const flagged = { ...cp, checkpoint: { ...cp.checkpoint, title: bi("Week 4 test", "แบบทดสอบ"), sections: [] } };
    expect(tags(checkCardPlanningNote(cpCtxOf({ checkpoints: [flagged] })))).toEqual(["card-planning-note:warning"]);
  });
  it("leaves time phrases alone: next week, two weeks, สัปดาห์หน้า, สัปดาห์นี้", () => {
    expect(tags(checkCardPlanningNote(withLesson((l) => ({ ...l, title: bi("Review: plans for next week", "ทบทวน: แผนสัปดาห์หน้า"), objectives: [bi("Talk about two weeks in May", "เล่าเรื่องสองสัปดาห์ในเดือนพฤษภาคม"), bi("Review this week's words", "ทบทวนคำของสัปดาห์นี้")] }))))).toEqual([]);
  });
});
