// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkIfWhetherAccept, checkReportedCommandForm, checkReportedForm, checkReportedQuestionOrder, checkReportedSameDayShift, checkReportedThatAccept } from "./reported-form";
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

describe("reported-that-accept (PR 114 review): told + person also needs said to + person; a Thai time after บอก needs the X said yesterday order", () => {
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

describe("reported-question-order (error): a reported or indirect question keeps the statement word order", () => {
  const run = (t: string, day = 295) => tags(checkReportedQuestionOrder(ctxOf(say(t, day), day)));
  it("asked + a question word + auxiliary / be + subject is an error (asked where was the station, asked me where did I live)", () => {
    for (const t of ["She asked where was the station.", "The nurse asked me where did I live.", "He asked what time was it.", "Dan asked Leo why was he late.", "Ann asked how much did it cost.", "The doctor asked when could I come.", "He asked what did I want.", "She asked who was he."]) expect(run(t), t).toEqual(["reported-question-order:error"]);
  });
  it("asked if / whether + question order is an error (asked if was he ready, asked me if did I like it)", () => {
    for (const t of ["Leo asked if was I ready.", "She asked me if did I like it.", "He asked whether could he help.", "The nurse asked me if had I eaten."]) expect(run(t), t).toEqual(["reported-question-order:error"]);
  });
  it("Do you know / Can you tell me / I wonder + a question word + question order is an error (Do you know where is the bank?)", () => {
    for (const t of ["Do you know where is the bank?", "Can you tell me what time is it?", "Could you tell me where does the bus stop?", "I wonder where is Leo.", "Do you know when does the shop open?", "I don't know where are my keys."]) expect(run(t), t).toEqual(["reported-question-order:error"]);
  });
  it("is quiet on statement order, on a question word that is the subject, on direct quotes and on ordinary questions", () => {
    for (const t of ["She asked where the station was.", "The nurse asked me where I lived.", "He asked what time it was.", "Leo asked if I was ready.", "She asked me whether I liked it.", "Do you know where the bank is?", "Can you tell me what time it is?",
      "She asked who was at the door.", "He asked what was wrong.", "Ann asked which bus was the right one.", "She asked what had happened.", "Where is the station?", "\"Where is the station?\" she asked.", "Leo asked Ray, \"How does a plane fly?\"",
      "Do you know a place where we can eat?", "Do you know how to swim?", "What did the nurse ask?", "When did he ask you?"]) expect(run(t), t).toEqual([]);
  });
  it("does not read a grammar card (it shows the wrong order on purpose)", () => {
    const card: Exercise = { id: exId(295, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ผิดบ่อย: She asked where was the station ✗ → She asked where the station was ✓", examples: [{ en: "She asked where the station was.", th: "ข" }], structures: ["reported-questions"] };
    expect(tags(checkReportedQuestionOrder(ctxOf(card, 295)))).toEqual([]);
  });
});

describe("reported-command-form (error): the classic mistakes of reported commands", () => {
  const run = (t: string, day = 296) => tags(checkReportedCommandForm(ctxOf(say(t, day), day)));
  it("told / asked + person + don't, said + person + to, said to + person + to, asked / told to + person, told + person + not + verb are errors", () => {
    for (const t of ["The doctor told me don't run.", "She told him do not eat it.", "The nurse asked us don't talk.", "He said me to rest.", "The doctor said him to stay at home.", "She said to me to wait.", "He asked to me to help.", "She told to him to sit down.", "The doctor told me not eat sugar.", "She told me to don't worry."]) expect(run(t), t).toEqual(["reported-command-form:error"]);
  });
  it("is quiet on the correct forms and on look-alikes", () => {
    for (const t of ["The doctor told me not to run.", "She told him to rest.", "The nurse asked us not to talk.", "He asked me to help.", "She said to me that she was tired.", "He talked to me.", "Say it to me again.", "I asked Rose to help.", "Don't run, the doctor told me.", "He told me not to.", "She told me the way to the station.", "He said to wait."]) expect(run(t), t).toEqual([]);
  });
});

describe("if-whether-accept (error): a typed reported or indirect yes / no question must be accepted with both if and whether", () => {
  const run = (accept: string[]) => tags(checkIfWhetherAccept(ctxOf(tr(accept, 295), 295)));
  it("asks for whether when only if is accepted, and the other way round", () => {
    expect(run(["She asked if I was ready"])).toEqual(["if-whether-accept:error"]);
    expect(run(["She asked me whether I was ready"])).toEqual(["if-whether-accept:error"]);
    expect(run(["Do you know if the shop is open"])).toEqual(["if-whether-accept:error"]);
    expect(checkIfWhetherAccept(ctxOf(tr(["She asked if I was ready"], 295), 295))[0].message).toContain('"She asked whether I was ready"');
  });
  it("is quiet when both are accepted, and on a condition with if", () => {
    expect(run(["She asked if I was ready", "She asked whether I was ready"])).toEqual([]);
    expect(run(["If it rains, I will stay home", "I will stay home if it rains"])).toEqual([]);
  });
});
