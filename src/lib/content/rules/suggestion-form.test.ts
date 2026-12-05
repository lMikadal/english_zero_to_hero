// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkHowAboutForm, checkLetsForm, checkQuestionTagForm, checkSuggestionAccept, checkWhyDontWeForm } from "./suggestion-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string, past?: string, pp?: string) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms: past && pp ? { past, pastParticiple: pp } : undefined });
const noun = (word: string) => vocabItem({ id: `v-${word}-n`, word, pos: "noun" });
const BANK = [vb("go", "went", "gone"), vb("have", "had", "had"), vb("eat", "ate", "eaten"), vb("take", "took", "taken"), vb("meet", "met", "met"), vb("play"), vb("like"), vb("swim", "swam", "swum"),
  vb("open"), vb("come", "came", "come"), vb("start"), vb("call"), vb("work"), vb("finish"), vb("smoke"), vb("close"), vb("ask"), vb("order"),
  noun("lunch"), noun("tea"), noun("beach"), noun("taxi"), noun("work"), noun("play"), noun("order"), noun("meeting"), noun("chess"), noun("car"), noun("window")];
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const say = (text: string, day = 346): Exercise => ({ id: exId(day, "speak"), type: "repeat_after_me", instruction, text });
const ctxOf = (ex: Exercise, day = 346) => buildContext(data([lessonFile(day, [], [ex])], [vocabFile(BANK)]));
const card = (en: string): Exercise => ({ id: exId(346, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ข", examples: [{ en, th: "ค" }], structures: ["suggestions-shall"] });
const tr = (accept: string[]): Exercise => ({ id: exId(346, "write"), type: "translate_th_en", instruction, th: "ไปทะเลกันไหม", accept });

describe("how-about-form (error): How about + to / a base verb: How about takes verb-ing or a noun", () => {
  const run = (t: string) => tags(checkHowAboutForm(ctxOf(say(t))));
  it("is an error on how about to + verb and how about + a base verb that is not a noun", () => {
    for (const t of ["How about to go to the beach?", "How about go to the beach?", "How about to have lunch?", "How about eat out tonight?"]) expect(run(t), t).toEqual(["how-about-form:error"]);
  });
  it("is quiet on how about + -ing, a noun, a pronoun, and on a base verb that is also a noun", () => {
    for (const t of ["How about going to the beach?", "How about lunch?", "How about you?", "How about tea?", "How about a play?", "How about it?"]) expect(run(t), t).toEqual([]);
  });
  it("does not read grammar cards", () => expect(tags(checkHowAboutForm(ctxOf(card("How about to go?"))))).toEqual([]));
});

describe("lets-form (error): Let's + to / verb-ing: let's takes the base verb", () => {
  const run = (t: string) => tags(checkLetsForm(ctxOf(say(t))));
  it("is an error on let's to + verb and let's + verb-ing", () => {
    for (const t of ["Let's to go.", "Let's going to the beach.", "Let’s to have lunch.", "OK, let's eating now."]) expect(run(t), t).toEqual(["lets-form:error"]);
  });
  it("is quiet on let's + base verb and let's not", () => {
    for (const t of ["Let's go.", "Let's have lunch.", "Let's not go.", "Let's meet at ten."]) expect(run(t), t).toEqual([]);
  });
});

describe("why-dont-we-form (error): Why don't we / you + to / verb-ing: the suggestion takes the base verb", () => {
  const run = (t: string) => tags(checkWhyDontWeForm(ctxOf(say(t))));
  it("is an error on why don't we to + verb and why don't we + verb-ing", () => {
    for (const t of ["Why don't we to go to the beach?", "Why don't we going home?", "Why don't you to take a taxi?"]) expect(run(t), t).toEqual(["why-dont-we-form:error"]);
  });
  it("is quiet on the base verb", () => {
    for (const t of ["Why don't we go to the beach?", "Why don't you take a taxi?", "Why don't we have lunch?"]) expect(run(t), t).toEqual([]);
  });
});

describe("suggestion-accept (error): a translate item that accepts one suggestion (Shall we / Let's / Why don't we / How about + -ing) accepts all four", () => {
  const run = (accept: string[]) => checkSuggestionAccept(ctxOf(tr(accept)));
  it("is an error when a form is missing, and names the missing sentences", () => {
    const ps = run(["Shall we go to the beach?"]);
    expect(tags(ps)).toEqual(["suggestion-accept:error"]);
    expect(ps[0].message).toContain("Let's go to the beach");
    expect(ps[0].message).toContain("Why don't we go to the beach");
    expect(ps[0].message).toContain("How about going to the beach");
  });
  it("is quiet when all four are there, and does not read Shall I (an offer) or Let's not", () => {
    expect(run(["Shall we go to the beach?", "Let's go to the beach", "Why don't we go to the beach?", "How about going to the beach?"])).toEqual([]);
    expect(run(["How about having lunch?", "Shall we have lunch?", "Let's have lunch", "Why don't we have lunch?"])).toEqual([]);
    expect(run(["Shall I open the window?"])).toEqual([]);
    expect(run(["Let's not go to the beach"])).toEqual([]);
  });
});

describe("question-tag-form: the tag repeats the auxiliary of the statement with the other polarity and the subject's pronoun", () => {
  const run = (t: string) => tags(checkQuestionTagForm(ctxOf(say(t))));
  it("is an error on a wrong auxiliary, a wrong pronoun, or a negative statement with a negative tag", () => {
    for (const t of ["You are coming, isn't it?", "You like tea, aren't you?", "She can swim, doesn't she?", "You were late, aren't you?", "He isn't here, isn't he?", "It's cold, isn't she?",
      "Leo plays chess, don't he?", "The meeting starts at ten, isn't it?", "You will come, don't you?"]) expect(run(t), t).toEqual(["question-tag-form:error"]);
  });
  it("is a warning on a positive statement with a positive tag (an echo tag exists, but not as a neutral question)", () => {
    for (const t of ["You are new, are you?", "It's cold, is it?"]) expect(run(t), t).toEqual(["question-tag-form:warning"]);
  });
  it("is quiet on the right tags", () => {
    for (const t of ["You are coming, aren't you?", "I'm late, aren't I?", "I'm not late, am I?", "It's a lovely day, isn't it?", "You like tea, don't you?", "Leo plays chess, doesn't he?",
      "Nan went home, didn't she?", "There's a meeting at ten, isn't there?", "You have a car, don't you?", "You have a car, haven't you?", "You've finished, haven't you?", "He's finished, hasn't he?",
      "She never eats meat, does she?", "Nobody called, did they?", "Let's go, shall we?", "Close the door, will you?", "The meeting starts at ten, doesn't it?", "Your boss is nice, isn't she?",
      "You can't come, can you?", "You won't be late, will you?", "Dan used to smoke, didn't he?", "Lovely weather, isn't it?", "Ann: You work here, don't you?", "\"You're new, aren't you?\" asked Dan.",
      "When you arrive, you'll call me, won't you?", "This is your bag, isn't it?", "Those are your keys, aren't they?", "Everyone was there, weren't they?"]) expect(run(t), t).toEqual([]);
  });
  it("does not read grammar cards", () => expect(tags(checkQuestionTagForm(ctxOf(card("You are coming, isn't it?"))))).toEqual([]));
});
