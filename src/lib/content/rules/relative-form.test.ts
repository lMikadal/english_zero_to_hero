// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkRelativeAccept, checkRelativeForm, PERSON_NOUNS } from "./relative-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const noun = (word: string) => vocabItem({ id: `v-${word}`, word, pos: "noun" });
const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}-verb`, word, pos: "verb", forms });
const BANK = [noun("man"), noun("woman"), noun("friend"), noun("teacher"), noun("bus"), noun("book"), noun("cake"), noun("film"), noun("shop"), noun("bag"), noun("phone"), noun("cat"), noun("team"), noun("day"), noun("news"), noun("thing"), noun("person"), noun("dish"),
  vb("live"), vb("read", { past: "read", pastParticiple: "read" }), vb("meet", { past: "met", pastParticiple: "met" }), vb("make", { past: "made", pastParticiple: "made" }), vb("like"), vb("sell", { past: "sold", pastParticiple: "sold" }), vb("go", { past: "went", pastParticiple: "gone" }), vb("tell", { past: "told", pastParticiple: "told" }), vb("work")];
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const ctxOf = (ex: Exercise) => buildContext(data([lessonFile(240, [], [ex])], [vocabFile(BANK)]));
const say = (text: string): Exercise => ({ id: exId(240, "speak"), type: "repeat_after_me", instruction, text });
const translate = (accept: string[]): Exercise => ({ id: exId(240, "write"), type: "translate_th_en", instruction, th: "ผู้ชายที่อยู่ที่นี่เป็นหมอ", accept } as Exercise);

describe("relative-form (error): the classic relative-clause mistakes of Thai learners", () => {
  const run = (t: string) => tags(checkRelativeForm(ctxOf(say(t))));
  it("knows the people nouns", () => {
    for (const w of ["man", "woman", "person", "people", "friend", "teacher", "doctor", "boy", "girl"]) expect(PERSON_NOUNS.has(w), w).toBe(true);
    for (const w of ["bus", "book", "cat", "fan", "team"]) expect(PERSON_NOUNS.has(w), w).toBe(false);
    // the people nouns of week 36 (family and relationships): "a girlfriend who is a nurse" is right, "a girlfriend which" is not
    for (const w of ["girlfriend", "boyfriend", "partner", "relative", "relatives", "grandchild", "grandchildren", "nephew", "niece", "twin", "twins", "grandparent", "grandparents"]) expect(PERSON_NOUNS.has(w), w).toBe(true);
    // day 364 draft: "my pupils who read every evening" was flagged as a thing; the school and job words of weeks 51-52 are people too
    for (const w of ["pupil", "pupils", "candidate", "candidates", "leader", "leaders", "head teacher"]) expect(PERSON_NOUNS.has(w.split(" ").pop() ?? w), w).toBe(true);
  });
  it("flags which for people and who for things", () => {
    for (const t of ["The man which lives here is a doctor.", "I have a friend which likes chess.", "The teacher which we met is kind.", "People which are kind smile a lot.", "The bus who goes to the market is red.", "I like the book who Leo wrote.", "The cake who Rose made is good.", "The shop assistants which work here are kind."]) expect(run(t), t).toEqual(["relative-form:error"]);
  });
  it("flags a doubled subject or object inside the clause", () => {
    for (const t of ["The man who he lives here is a doctor.", "The bus that it goes to the market is red.", "The shop which it is near the park is closed.", "The book that I read it is good.", "The cake which Rose made it is delicious.", "The man who I met him is a doctor.", "The woman that we like her is a teacher."]) expect(run(t), t).toEqual(["relative-form:error"]);
  });
  it("flags what as a relative pronoun", () => {
    for (const t of ["The thing what I like is chess.", "This is the book what Leo read.", "The dish what Rose made was good."]) expect(run(t), t).toEqual(["relative-form:error"]);
  });
  it("is quiet on correct relatives, question words, that as a determiner and so ... that", () => {
    for (const t of ["The man who lives here is a doctor.", "The man that lives here is a doctor.", "The bus which goes to the market is red.", "The bus that goes to the market is red.", "The book that I read is good.", "The book I read is good.", "The man who I met is a doctor.", "The cake which Rose made is delicious.",
      "Who is that man?", "Which bag is yours?", "What did Leo read?", "That book is mine.", "Leo was so tired that he slept.", "I study so that I can pass.", "Tell the teacher what you saw.", "I gave the man that book.", "The cat who lives next door is old.", "The team who won is happy.",
      "I heard the news that it is closed.", "The shop which it sells is new.", "The day that I met Ann was sunny.", "The person that I gave it to is Leo.", "The book that I gave him is old.", "The man who lives here likes it.", "Leo's cousin: Which printer is ours?", "The shop assistants who work here are kind.", "The nurses that work here are kind.", "Dan's friend: Who is that?"]) expect(run(t), t).toEqual([]);
  });
  it("does not read a grammar card (it shows the mistake on purpose)", () => {
    const card = { id: exId(240, "listen"), type: "grammar_note", instruction, titleTh: "ที่", bodyTh: "The man which lives here ✗", examples: [{ en: "The man which lives here is a doctor.", th: "ผู้ชาย" }], structures: ["defining-relative"] } as Exercise;
    expect(checkRelativeForm(ctxOf(card))).toEqual([]);
  });
});

describe("relative-accept (error): a translation with a relative clause accepts the other correct relative pronouns", () => {
  const run = (accept: string[]) => checkRelativeAccept(ctxOf(translate(accept)));
  it("asks for that when only who / which is accepted, and for who / which when only that is", () => {
    expect(run(["The man who lives here is a doctor"])[0].message).toContain("The man that lives here is a doctor");
    expect(run(["The bus which goes to the market is red"])[0].message).toContain("The bus that goes to the market is red");
    expect(run(["The man that lives here is a doctor"])[0].message).toContain("The man who lives here is a doctor");
    expect(run(["The bus that goes to the market is red"])[0].message).toContain("The bus which goes to the market is red");
    expect(tags(run(["The man who lives here is a doctor"]))).toEqual(["relative-accept:error"]);
  });
  it("asks for the form without a relative pronoun when the pronoun is the object", () => {
    expect(run(["The cake that Rose made is delicious", "The cake which Rose made is delicious"])[0].message).toContain("The cake Rose made is delicious");
    expect(run(["The man who I met is a doctor", "The man that I met is a doctor"])[0].message).toContain("The man I met is a doctor");
  });
  it("is quiet when every form is there, and never asks for a zero relative in subject position", () => {
    expect(run(["The man who lives here is a doctor", "The man that lives here is a doctor"])).toEqual([]);
    expect(run(["The bus that goes to the market is red", "The bus which goes to the market is red"])).toEqual([]);
    expect(run(["The cake that Rose made is delicious", "The cake which Rose made is delicious", "The cake Rose made is delicious"])).toEqual([]);
    expect(run(["The man who I met is a doctor", "The man that I met is a doctor", "The man I met is a doctor"])).toEqual([]);
    expect(run(["Who is that man", "That book is mine", "Leo was so tired that he slept"])).toEqual([]);
  });
  it("reads a plural people noun as people", () => {
    expect(run(["The assistants who work here are kind", "The assistants that work here are kind"])).toEqual([]);
    expect(run(["The assistants that work here are kind"])[0].message).toContain("The assistants who work here are kind");
  });
  it("leaves nouns that are neither clearly people nor things (team, cat) to the writer for who / which", () => {
    expect(run(["The cat that lives next door is old"])).toEqual([]);
  });
});

describe("relative-form (error), weeks 36-37: where / whose mistakes", () => {
  const bank = [...BANK, noun("place"), noun("town"), noun("house"), noun("village"), noun("car"), noun("cafe"), noun("mother"), vb("buy", { past: "bought", pastParticiple: "bought" }), vb("grow", { past: "grew", pastParticiple: "grown" })];
  const run = (t: string) => tags(checkRelativeForm(buildContext(data([lessonFile(246, [], [{ id: exId(246, "speak"), type: "repeat_after_me", instruction, text: t } as Exercise])], [vocabFile(bank)]))));
  it("flags which / that for a place where the clause has no object and no preposition (use where or in which)", () => {
    for (const t of ["This is the place which I was born.", "The town that Ray was born is small.", "The house which we lived was old.", "This is the cafe that we met.", "The village which my mother grew up is near Chiang Mai.", "The town that I live is quiet."]) expect(run(t), t).toEqual(["relative-form:error"]);
  });
  it("is quiet on where, on a preposition at the end, and on a clause with an object", () => {
    for (const t of ["This is the place where I was born.", "The house that we lived in was old.", "The town that I live in is quiet.", "The house which I bought is old.", "The cafe that Rose likes is near the bank.", "The village where my mother grew up is near Chiang Mai.", "The house in which I was born is old.", "The house that is near the bank is old.", "The place that I like is quiet."]) expect(run(t), t).toEqual([]);
  });
  it("flags who's for whose (who's is who is) and a possessive after whose", () => {
    for (const t of ["The man who's car is red is a doctor.", "Who's bag is this?", "The woman whose her bag is red is Ann.", "The man whose the car is red is a doctor."]) expect(run(t), t).toEqual(["relative-form:error"]);
  });
  it("is quiet on whose + noun and on who's + an adjective, a determiner or -ing", () => {
    for (const t of ["The man whose car is red is a doctor.", "Whose bag is this?", "The man who's a doctor lives here.", "The girl who's late is Ann.", "The man who's reading is my friend.", "Who's that man?"]) expect(run(t), t).toEqual([]);
  });
});


describe("a reporting verb + a time word + that is a reported statement, not a relative clause (PR 114 review: said on Monday that ...)", () => {
  const bank = [...BANK, noun("monday"), noun("week"), noun("secretary")];
  const ctx = (ex: Exercise) => buildContext(data([lessonFile(289, [], [ex])], [vocabFile(bank)]));
  it("relative-form is quiet on said / told (me) + on Monday / last week / that day + that", () => {
    for (const t of ["He said on Monday that he was very busy that day.", "She told me last week that she would call.", "The secretary said on Monday that Dan would call the next day.", "He told me on Monday that it was ready."]) expect(tags(checkRelativeForm(ctx(say(t)))), t).toEqual([]);
  });
  it("relative-accept does not ask for which / no-that forms of it", () => {
    const tr = (accept: string[]): Exercise => ({ id: exId(289, "write"), type: "translate_th_en", instruction, th: "เขาบอกว่า", accept } as Exercise);
    expect(tags(checkRelativeAccept(ctx(tr(["He said on Monday that he was very busy that day"]))))).toEqual([]);
  });
  it("a real relative clause after a time word is still read", () => {
    expect(tags(checkRelativeForm(ctx(say("The day that it is hot is a good day."))))).toEqual(["relative-form:error"]);
  });
});
