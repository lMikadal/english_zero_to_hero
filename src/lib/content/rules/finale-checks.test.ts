// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkModelMeetsChecklist, checkOpenerNotLast, checkStudentAccept } from "./finale-checks";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const ctxOf = (exs: Exercise[], type: "lesson" | "challenge" = "challenge") => {
  const f = lessonFile(364, [], exs);
  f.lesson.type = type;
  return buildContext(data([f], [vocabFile([vocabItem({ id: "v-cat" })])]));
};
const passage = (text: string): Exercise => ({ id: exId(364, "read"), type: "read_passage", instruction, text, questions: [{ question: { en: "Q?", th: "คำถาม" }, choices: ["a", "b"], answer: 0 }] });
const write = (th: string): Exercise => ({ id: exId(364, "write"), type: "free_write", instruction: { th }, prompt: "Write an opinion paragraph.", minWords: 110 });
const tr = (th: string, accept: string[], n = 2): Exercise => ({ id: exId(364, "write", n), type: "translate_th_en", instruction, th, accept });
const arrange = (answer: string, accept?: string[]): Exercise => ({ id: exId(364, "write", 3), type: "arrange_words", instruction, words: answer.split(" "), answer, ...(accept ? { accept } : {}) });

const CHECKLIST = "เขียนเสร็จแล้วตรวจตามรายการ: (1) ประโยคแรกขึ้นต้นด้วย In my opinion, (2) เหตุผลข้อที่สองขึ้นต้นด้วย Also, หรือ In addition, (3) ใช้คำเชื่อมที่เรียนมาอย่างน้อยหนึ่งคำ (although, therefore, despite หรือ so that) (4) นับคำ";

describe("model-meets-checklist (error): the model of a challenge must pass its own checklist", () => {
  it("flags a model that uses none of a quoted group (day 364 draft: although / therefore / despite / so that all missing)", () => {
    const model = passage("In my opinion, it is good. Also, it is cheap. It is easy to stop, so you need a goal.");
    expect(tags(checkModelMeetsChecklist(ctxOf([model, write(CHECKLIST)])))).toEqual(["model-meets-checklist:error"]);
  });
  it("flags a missing opener that the checklist asks the paragraph to start a sentence with", () => {
    const model = passage("I think it is good. In addition, it is cheap. Therefore, you need a goal.");
    expect(tags(checkModelMeetsChecklist(ctxOf([model, write(CHECKLIST)])))).toEqual(["model-meets-checklist:error"]);
  });
  it("is quiet when one word of every group is in the model", () => {
    const model = passage("In my opinion, it is good. In addition, it is cheap. Therefore, you need a goal.");
    expect(tags(checkModelMeetsChecklist(ctxOf([model, write(CHECKLIST)])))).toEqual([]);
  });
  it("reads the groups from the checklist field too (the items moved out of the instruction), for free_write and speak_answer", () => {
    const model = passage("In my opinion, it is good. In addition, it is cheap. It is easy to stop, so you need a goal.");
    const listed = (ex: Exercise): Exercise => ({ ...ex, instruction: { th: "เขียนเสร็จแล้วติ๊กข้อที่ทำได้" }, checklist: [{ th: "เหตุผลข้อที่สองขึ้นต้นด้วย Also, หรือ In addition," }, { th: "ใช้คำเชื่อมอย่างน้อยหนึ่งคำ (although, therefore, despite หรือ so that)" }] } as Exercise);
    expect(tags(checkModelMeetsChecklist(ctxOf([model, listed(write("x"))])))).toEqual(["model-meets-checklist:error"]);
    const speak: Exercise = { id: exId(364, "speak"), type: "speak_answer", instruction, prompt: "Talk.", sampleAnswer: "In my opinion, it is good." };
    expect(tags(checkModelMeetsChecklist(ctxOf([model, listed(speak)])))).toEqual(["model-meets-checklist:error"]);
    expect(tags(checkModelMeetsChecklist(ctxOf([passage("In addition, it is cheap. Therefore, it is good."), listed(write("x"))])))).toEqual([]);
  });
  it("reads only challenge lessons", () => {
    const model = passage("Nothing here.");
    expect(tags(checkModelMeetsChecklist(ctxOf([model, write(CHECKLIST)], "lesson")))).toEqual([]);
  });
});

describe("opener-not-last (error): a sentence-opening phrase at the end of an accepted answer", () => {
  it("flags in conclusion / however / for example / in addition / therefore at the end (d356 review)", () => {
    expect(tags(checkOpenerNotLast(ctxOf([arrange("In conclusion technology is a useful tool", ["Technology is a useful tool in conclusion"])], "lesson")))).toEqual(["opener-not-last:error"]);
    expect(tags(checkOpenerNotLast(ctxOf([tr("ก", ["It is cheap, however", "It is cheap, therefore"])], "lesson")))).toEqual(["opener-not-last:error", "opener-not-last:error"]);
  });
  it("is quiet on the opener at the start and on in my opinion at the end", () => {
    expect(tags(checkOpenerNotLast(ctxOf([tr("ก", ["In conclusion, it is cheap", "It is cheap in my opinion", "However, it is cheap"])], "lesson")))).toEqual([]);
  });
});

describe("student-accept (warning): นักเรียน accepted as pupil but never as student", () => {
  it("warns when the Thai has นักเรียน, an accept has pupil and none has student (d363 review)", () => {
    expect(tags(checkStudentAccept(ctxOf([tr("นักเรียนถามฉัน", ["The pupils asked me"])], "lesson")))).toEqual(["student-accept:warning"]);
  });
  it("is quiet when a student form is there or the Thai has no นักเรียน", () => {
    expect(tags(checkStudentAccept(ctxOf([tr("นักเรียนถามฉัน", ["The pupils asked me", "The students asked me"])], "lesson")))).toEqual([]);
    expect(tags(checkStudentAccept(ctxOf([tr("เด็กถามฉัน", ["The pupils asked me"])], "lesson")))).toEqual([]);
  });
});
