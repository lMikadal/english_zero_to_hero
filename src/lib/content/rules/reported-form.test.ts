// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkReportedForm, checkReportedSameDayShift, checkReportedThatAccept } from "./reported-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
const BANK = [vb("say", { past: "said", pastParticiple: "said" }), vb("tell", { past: "told", pastParticiple: "told" }), vb("come", { past: "came", pastParticiple: "come" }), vb("call"), vb("like"), vb("open"), vb("leave", { past: "left", pastParticiple: "left" })];
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const say = (text: string, day = 288): Exercise => ({ id: exId(day, "speak"), type: "repeat_after_me", instruction, text });
const tr = (accept: string[], day = 288): Exercise => ({ id: exId(day, "write"), type: "translate_th_en", instruction, th: "ก", accept });
const ctxOf = (ex: Exercise, day = 288) => buildContext(data([lessonFile(day, [], [ex])], [vocabFile(BANK)]));

describe("reported-form: the classic mistakes of reported statements", () => {
  const run = (t: string) => tags(checkReportedForm(ctxOf(say(t))));
  it("said + a person (said me / said him that ...) is an error: told me / said to me", () => {
    for (const t of ["He said me that he was tired.", "Rose said him she would call.", "They said us that the shop was closed.", "Leo says me he is hungry."]) expect(run(t), t).toEqual(["said-me:error"]);
  });
  it("told without a person (told that he ..., told he ...) is an error: told me that / said that", () => {
    for (const t of ["He told that he was tired.", "She told she would call.", "They told that they were late."]) expect(run(t), t).toEqual(["told-that:error"]);
  });
  it("said (that) + subject + will in a model is a warning: the report usually moves to would", () => {
    for (const t of ["He said that he will come.", "Dan said he'll call later.", "Rose said Leo will be late."]) expect(run(t), t).toEqual(["said-will:warning"]);
  });
  it("is quiet on the correct forms and on words that only look like them", () => {
    for (const t of ["He told me that he was tired.", "He said to me that he was tired.", "He said that he would come.", "Read the words and say them again.", "I told that story to Ann.", "I told you so.", "Dan says he will call later.", "He told them the news.", "She said hello to us.", "Say them slowly."]) expect(run(t), t).toEqual([]);
  });
  it("does not read a grammar card (a card shows the wrong form on purpose) or an extra accepted answer for said-will", () => {
    const card: Exercise = { id: exId(288, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ผิดบ่อย: He said me ✗ → He told me ✓", examples: [{ en: "He said that he would come.", th: "ข" }], structures: ["reported-statements"] };
    expect(tags(checkReportedForm(ctxOf(card)))).toEqual([]);
    expect(tags(checkReportedForm(ctxOf(tr(["He said that he would come", "He said that he will come"]))))).toEqual([]);
    expect(tags(checkReportedForm(ctxOf(tr(["He said that he will come"]))))).toEqual(["said-will:warning"]);
  });
});

describe("reported-that-accept (error): a typed reported statement must be accepted with and without that", () => {
  const run = (accept: string[]) => tags(checkReportedThatAccept(ctxOf(tr(accept))));
  it("asks for the form without that when only the form with that is accepted, and the other way round", () => {
    expect(run(["He said that he would come"])).toEqual(["reported-that-accept:error"]);
    expect(run(["He said he would come"])).toEqual(["reported-that-accept:error"]);
    expect(run(["Rose told me that the shop was closed"])).toEqual(["reported-that-accept:error"]);
    expect(run(["Rose told Leo the shop was closed"])).toEqual(["reported-that-accept:error"]);
    expect(checkReportedThatAccept(ctxOf(tr(["He said that he would come"])))[0].message).toContain('"He said he would come"');
  });
  it("is quiet when both forms are accepted, and on sentences that are not reported statements", () => {
    expect(run(["He said that he would come", "He said he would come"])).toEqual([]);
    expect(run(["Rose told me that the shop was closed", "Rose told me the shop was closed", "Rose said that the shop was closed", "Rose said the shop was closed", "Rose said to me that the shop was closed", "Rose said to me the shop was closed"])).toEqual([]);
    expect(run(["Ann told me a story", "Leo said hello", "Dan told him to rest", "Ray says a calm life is good"])).toEqual([]);
  });
});

describe("reported-that-accept (PR #114 review): told + person also needs said to + person; a Thai time after บอก needs the X said yesterday order", () => {
  const trTh = (th: string, accept: string[]): Exercise => ({ id: exId(288, "write"), type: "translate_th_en", instruction, th, accept });
  const msgs = (th: string, accept: string[]) => checkReportedThatAccept(ctxOf(trTh(th, accept))).map((p) => p.message).join(" ");
  it("asks for said to me when told me is accepted", () => {
    const m = msgs("แนนบอกฉันว่าเธอเหนื่อย", ["Nan told me that she was tired", "Nan told me she was tired"]);
    expect(m).toContain('"Nan said to me that she was tired"');
    expect(m).toContain('"Nan said to me she was tired"');
    expect(msgs("แนนบอกฉันว่าเธอเหนื่อย", ["Nan told me that she was tired", "Nan told me she was tired", "Nan said to me that she was tired", "Nan said to me she was tired"])).toBe("");
  });
  it("asks for X said yesterday ... when the Thai puts เมื่อวาน after บอก, and not when it comes first", () => {
    const acc = ["Yesterday Nan said that she was tired", "Yesterday Nan said she was tired"];
    expect(msgs("แนนบอกเมื่อวานว่าเธอเหนื่อย", acc)).toContain('"Nan said yesterday that she was tired"');
    expect(msgs("เมื่อวานแนนบอกว่าเธอเหนื่อย", acc)).toBe("");
  });
});

describe("reported-same-day-shift (warning): the next day / that day in a report with no other day in the item", () => {
  const run = (t: string) => tags(checkReportedSameDayShift(ctxOf(say(t, 292), 292)));
  it("warns when nothing in the item says the report is told on another day", () => {
    for (const t of ["Leo: He came at ten. He said that the pipe was old, and he would come back the next day.", "Ann called. She said she was busy that day.", "Dan is out. He told me he would call the following day."]) expect(run(t), t).toEqual(["reported-same-day-shift:warning"]);
  });
  it("is quiet when another day is named, and on a sentence that is not a report", () => {
    for (const t of ["On Monday he said he would come back the next day.", "Mali called on Monday. She said she would call again the following day.", "Yesterday Nan told me she was busy that day.", "Last week Ann said she would come the next day.", "We went home, and the next day it rained.", "He said he would come back tomorrow.", "He said he would call the next day."]) expect(run(t), t).toEqual([]);
  });
});
