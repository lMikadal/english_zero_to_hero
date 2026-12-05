// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkBodyPartPossessive, checkModalOf, checkMustPastObligation, checkNonDefiningThat, checkWishCouldPast, checkWishForm, checkWishWould } from "./regret-form";
import { checkThirdConditionalForm } from "./third-conditional-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string, past?: string, pp?: string) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms: past && pp ? { past, pastParticiple: pp } : undefined });
const noun = (word: string) => vocabItem({ id: `v-${word}`, word, pos: "noun" });
const BANK = [vb("go", "went", "gone"), vb("see", "saw", "seen"), vb("take", "took", "taken"), vb("eat", "ate", "eaten"), vb("know", "knew", "known"), vb("leave", "left", "left"),
  vb("forget", "forgot", "forgotten"), vb("be", "was", "been"), vb("sleep", "slept", "slept"), vb("visit"), vb("rest"), vb("finish"), vb("work"), vb("live"),
  noun("festival"), noun("friend"), noun("house"), noun("day"), noun("town"), noun("river"), noun("brother")];
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const say = (text: string, day = 330): Exercise => ({ id: exId(day, "speak"), type: "repeat_after_me", instruction, text });
const ctxOf = (ex: Exercise, day = 330) => buildContext(data([lessonFile(day, [], [ex])], [vocabFile(BANK)]));
const card = (bodyTh: string, en: string): Exercise => ({ id: exId(330, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh, examples: [{ en, th: "ข" }], structures: ["should-have"] });

describe("modal-of (error): should of / must of / would of / could of / might of + a verb is a spelling of the weak 've", () => {
  const run = (t: string) => tags(checkModalOf(ctxOf(say(t))));
  it("is an error on a modal + of + a participle or a past form", () => {
    for (const t of ["You should of gone to bed.", "He must of been tired.", "I would of come.", "She could of seen it.", "It might of rained.", "We shouldn't of eaten it.", "They must of forgot."]) expect(run(t), t).toEqual(["modal-of:error"]);
  });
  it("is quiet on the right forms and on of after other words", () => {
    for (const t of ["You should have gone to bed.", "He must've been tired.", "A lot of people came.", "I think of you.", "Some of them went home.", "The first of May was hot."]) expect(run(t), t).toEqual([]);
  });
});

describe("third-conditional-form (error) reads every perfect modal: should / must / might / can't / may have + a past form that is not the participle", () => {
  const run = (t: string) => tags(checkThirdConditionalForm(ctxOf(say(t))));
  it("is an error on should have went, must have went, can't have went, might've saw, may have took", () => {
    for (const t of ["You should have went to bed.", "He must have went home.", "It can't have went far.", "She might've saw it.", "They may have took the bus.", "He shouldn't have ate it.", "It couldn't have went."]) expect(run(t), t).toEqual(["third-conditional-form:error"]);
  });
  it("is quiet on the participles", () => {
    for (const t of ["You should have gone to bed.", "He must have left it.", "It can't have been Leo.", "She might've seen it.", "They may have taken the bus.", "He shouldn't have eaten it."]) expect(run(t), t).toEqual([]);
  });
});

describe("wish-form (error): I wish + a present form (I wish I have) is wrong: wish takes the past for now", () => {
  const run = (t: string) => tags(checkWishForm(ctxOf(say(t))));
  it("is an error on wish + subject + have / has / am / is / are / can / will / don't", () => {
    for (const t of ["I wish I have more time.", "I wish I can swim.", "Leo wishes he is taller.", "I wish I am rich.", "We wish we don't have to work.", "I wish it will stop raining.", "I wish my brother lives near me."]) expect(run(t), t).toEqual(["wish-form:error"]);
  });
  it("is quiet on the past forms and on wish + person + noun", () => {
    for (const t of ["I wish I had more time.", "I wish I could swim.", "Leo wishes he was taller.", "I wish I were rich.", "I wish you a happy birthday.", "We wish you a good trip.", "I wish I had known.", "I wish my brother lived near me."]) expect(run(t), t).toEqual([]);
  });
  it("does not read a grammar card (it shows the wrong form on purpose)", () => expect(tags(checkWishForm(ctxOf(card("ผิดบ่อย: I wish I have ✗", "I wish I had more time."))))).toEqual([]));
});

describe("wish-would (warning): I wish I would ... for your own wish: use I wish I could / I wish I had", () => {
  const run = (t: string) => tags(checkWishWould(ctxOf(say(t))));
  it("is a warning on I wish I would / we wish we would", () => {
    for (const t of ["I wish I would have more time.", "We wish we would live near the sea.", "I wish I wouldn't eat so much."]) expect(run(t), t).toEqual(["wish-would:warning"]);
  });
  it("is quiet on another person (a complaint is English) and on could / had", () => {
    for (const t of ["I wish you would call me.", "I wish it would stop raining.", "I wish I could go.", "I wish I had more time."]) expect(run(t), t).toEqual([]);
  });
});

describe("must-past-obligation (warning): must + a base verb with a finished past time is had to", () => {
  const run = (t: string) => tags(checkMustPastObligation(ctxOf(say(t))));
  it("is a warning on must / mustn't + a base verb with yesterday / last ... / ago", () => {
    for (const t of ["Yesterday I must go to work.", "Last week we must finish the work.", "Two days ago he must rest.", "I must visit my friend yesterday."]) expect(run(t), t).toEqual(["must-past-obligation:warning"]);
  });
  it("is quiet on had to, on must now, on must have + participle (a guess), on must be, and on must in a reported statement", () => {
    for (const t of ["Yesterday I had to go to work.", "You must go to bed now.", "He must have gone home yesterday.", "He must be tired after yesterday.", "Yesterday the doctor said that I must rest.", "Yesterday she told me that I must rest.", "Last week the water stopped, and Leo learned that we must not waste water."]) expect(run(t), t).toEqual([]);
  });
});

describe("non-defining-that (error): never that after a comma in a non-defining relative clause", () => {
  const run = (t: string) => tags(checkNonDefiningThat(ctxOf(say(t))));
  it("is an error on a name + comma + that + a clause, and on a noun + comma + that ... + a second comma", () => {
    for (const t of ["Bangkok, that is the capital, is hot.", "Leo, that is nine, likes chess.", "My brother, that lives in Bangkok, is a doctor.", "The festival, that I love, is in November."]) expect(run(t), t).toEqual(["non-defining-that:error"]);
  });
  it("is quiet on which / who after the comma, on defining that, and on a comma + that is ... with no second comma", () => {
    for (const t of ["Ann, who is nine, likes chess.", "The festival that I love is in November.", "It was a good day, that is true.", "I was tired after the festival, that is why I slept.", "Leo said, that was fun."]) expect(run(t), t).toEqual([]);
  });
});

describe("body-part-possessive (warning, review PR 123): a person hurts HIS / HER / MY body part, not the body part", () => {
  const run = (t: string) => tags(checkBodyPartPossessive(ctxOf(say(t))));
  it("warns on a person subject + injure / hurt / break / cut + the + a body part", () => {
    for (const t of ["Last month Nan injured the ankle at the gym.", "I hurt the knee.", "Leo broke the arm.", "He has hurt the back.", "She cut the hand."]) expect(run(t), t).toEqual(["body-part-possessive:warning"]);
  });
  it("is quiet on the possessive, on a non-person subject and on other nouns", () => {
    for (const t of ["Nan injured her ankle at the gym.", "The fall hurt the knee.", "Leo broke the window.", "I cut the cake.", "The doctor looked at the knee."]) expect(run(t), t).toEqual([]);
  });
});

describe("wish-could-past (warning, review PR 123): I wish I could ... in a text about a finished time is a present wish", () => {
  const passage = (text: string): Exercise => ({ id: exId(335, "read"), type: "read_passage", instruction, text, questions: [{ question: { en: "Q?", th: "ถาม" }, choices: ["a", "b"], answer: 0 }] });
  const run = (t: string) => tags(checkWishCouldPast(buildContext(data([lessonFile(335, [], [passage(t)])], [vocabFile(BANK)]))));
  it("warns when the text tells a finished time and has no now / today", () => {
    expect(run("Last week I visited Thailand. I wish I could stay longer!")).toEqual(["wish-could-past:warning"]);
    expect(run("Yesterday we went to the beach. We wish we could stay there.")).toEqual(["wish-could-past:warning"]);
  });
  it("is quiet on I wish I had stayed, on a wish about now, and without a finished time", () => {
    for (const t of ["Last week I visited Thailand. I wish I had stayed longer!", "Last week I hurt my knee. Now I wish I could run.", "I wish I could swim.", "Ray ran fast in his youth. Today he wishes he could run."]) expect(run(t), t).toEqual([]);
  });
});
