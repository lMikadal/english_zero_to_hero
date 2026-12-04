// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkQuestionOrder, checkSubjectQuestion } from "./question-order";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const bank = [vocabItem({ id: "v-fall", word: "fall", pos: "verb", forms: { past: "fell", pastParticiple: "fallen" } }), vocabItem({ id: "v-ring", word: "ring", pos: "verb", forms: { past: "rang", pastParticiple: "rung" } }), vocabItem({ id: "v-see", word: "see", pos: "verb", forms: { past: "saw", pastParticiple: "seen" } }), ...["sleep", "live", "stay", "come", "want", "like", "happen", "wake", "work", "go", "leave", "arrive"].map((w) => vocabItem({ id: `v-${w}`, word: w, pos: "verb" })), vocabItem({ id: "v-time", word: "time" }), vocabItem({ id: "v-colour", word: "colour" })];
const say = (text: string): Exercise => ({ id: exId(134, "speak"), type: "repeat_after_me", instruction, text });
const ctx = (text: string) => buildContext(data([lessonFile(134, [], [say(text)])], [vocabFile(bank)]));

describe("question-word-order (error): a question word needs do / does / did / be before the subject", () => {
  it("flags the Thai-learner orders", () => {
    for (const t of ["Where you live?", "What you are doing?", "Why you didn't come?", "How long you stay?", "What time you wake up?", "When he comes?", "Where she is?", "Which bag you like?", "How old he is?", "Who you like?", "Leo: Where Leo works?", "Where the market is?", "What time the bus leaves?", "Where your bag is?", "Who the teacher is?", "What this is?"]) {
      const out = checkQuestionOrder(ctx(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "question-word-order" });
    }
  });
  it("is quiet for the right order, subject questions and statements", () => {
    for (const t of ["Where do you live?", "What are you doing?", "Why didn't you come?", "How long do you stay?", "What time do you wake up?", "When does he come?", "Where is she?", "How old is he?", "Who lives here?", "Who is that?", "What is your name?", "How are you?", "What a nice day!", "Where is Leo?", "Who does Leo like?", "How often do you swim?", "Where you live is nice.", "What about you and Leo?", "How about Leo and Ann?", "What about the bank?", "How about you?", "Which bus goes to the airport?", "Whose bag is this?", "What colour is your bag?", "Where is the market?", "What time does the bus leave?", "What these words mean", "Which part of the word is stronger?"]) expect(checkQuestionOrder(ctx(t)), t).toEqual([]);
  });
  it("reads might and may as helpers (week 38): What might it be? is the right order, What it might be? is not", () => {
    for (const t of ["What might it be?", "Where may he be?", "Who might it be?", "What might Leo want?"]) expect(checkQuestionOrder(ctx(t)), t).toEqual([]);
    for (const t of ["What it might be?", "Where he may be?"]) expect(checkQuestionOrder(ctx(t)), t).toHaveLength(1);
  });
  it("reads an accepted answer without a question mark", () => {
    const ex = { id: exId(134, "write", 3), type: "translate_th_en", instruction, th: "ก", accept: ["Where do you live", "Where you live"] } as Exercise;
    expect(checkQuestionOrder(buildContext(data([lessonFile(134, [], [ex])], [vocabFile(bank)])))).toHaveLength(1);
  });
});

describe("question-word-order: When + a clause + a main clause is not a question (week 26)", () => {
  it("is quiet for 'When the phone rang I was cooking' and 'When Leo fell he was riding his bike' as an accepted answer", () => {
    const acc = (t: string) => checkQuestionOrder(buildContext(data([lessonFile(176, [], [{ id: exId(176, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["Ok it", t] } as Exercise])], [vocabFile(bank)])));
    for (const t of ["When the phone rang I was cooking", "When Leo fell he was riding his bike", "When you arrived he left"]) expect(acc(t), t).toEqual([]);
    // a fronted when-clause with its comma and a main clause without a pronoun subject (an imperative, a noun phrase)
    for (const t of ["When the light is red, don't cross the road", "When I was sleeping, the alarm rang", "When there is an emergency, call an ambulance"]) expect(acc(t), t).toEqual([]);
  });
  it("is quiet when the when-clause ends in an object: the main clause is a subject + was / were / a verb (week 26 review)", () => {
    const acc = (t: string) => checkQuestionOrder(buildContext(data([lessonFile(178, [], [{ id: exId(178, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["Ok it", t] } as Exercise])], [vocabFile(bank)])));
    for (const t of ["When Tom found a magic box he was walking in the forest", "When Leo found the bag he wanted it"]) expect(acc(t), t).toEqual([]);
  });
  it("still flags a real question with the wrong order", () => {
    for (const t of ["When you arrive?", "When you leave work?"]) expect(checkQuestionOrder(ctx(t)).length, t).toBe(1);
  });
  it("is quiet when the main clause starts with a determiner right after a verb form: 'When Leo was sleeping the alarm rang' (checkpoint 180 review)", () => {
    const acc = (t: string) => checkQuestionOrder(buildContext(data([lessonFile(179, [], [{ id: exId(179, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["Ok it", t] } as Exercise])], [vocabFile(bank)])));
    for (const t of ["When Leo was sleeping the alarm rang", "When Leo was sleeping the alarm clock rang", "When Leo was sleeping his alarm rang", "When he was sleeping an alarm rang", "When you arrived a man was sleeping"]) expect(acc(t), t).toEqual([]);
    expect(checkQuestionOrder(ctx("When Leo was sleeping the alarm rang.")), "a statement in a text").toEqual([]);
  });
  it("still flags a wrong question whose object starts with a determiner: with '?', or with no verb after the determiner", () => {
    for (const t of ["When you saw the man?", "When Leo was sleeping the alarm rang?", "Where you are going?", "Where you saw the man?"]) expect(checkQuestionOrder(ctx(t)).length, t).toBe(1);
    const acc = (t: string) => checkQuestionOrder(buildContext(data([lessonFile(179, [], [{ id: exId(179, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["Ok it", t] } as Exercise])], [vocabFile(bank)])));
    for (const t of ["When you saw the man", "Where Leo was sleeping the alarm rang"]) expect(acc(t).length, t).toBe(1);
  });
});

describe("subject-question (error): who / what / which + a verb, no do / does / did", () => {
  it("flags 'Who does live here?', 'What did happen?'", () => {
    for (const t of ["Who does live here?", "What did happen?", "Who do want tea?", "Which student does come?"]) {
      const out = checkSubjectQuestion(ctx(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "subject-question" });
    }
  });
  it("is quiet when a subject stands between do and the verb", () => {
    for (const t of ["Who lives here?", "What happened?", "Who does Leo like?", "What does it mean?", "What do you want?", "Who do they like?", "Which bag does she like?"]) expect(checkSubjectQuestion(ctx(t)), t).toEqual([]);
  });
});

describe("question-word-order: a when-clause with a place or time phrase before the main clause is a statement (week 40, no comma in accepts)", () => {
  it("is quiet for 'When we arrived at the hotel the restaurant had closed' and 'When the firefighters arrived yesterday everyone had left'", () => {
    const bank40 = [...bank, vocabItem({ id: "v-get", word: "get", pos: "verb", forms: { past: "got", pastParticiple: "got" } }), vocabItem({ id: "v-feed", word: "feed", pos: "verb", forms: { past: "fed", pastParticiple: "fed" } })];
    const acc = (t: string) => checkQuestionOrder(buildContext(data([lessonFile(275, [], [{ id: exId(275, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["Ok it", t] } as Exercise])], [vocabFile(bank40)])));
    for (const t of ["When we arrived at the hotel the restaurant had closed", "When we got home the neighbour had fed the rabbit", "When the firefighters arrived yesterday everyone had left the shop", "When Nan arrived at the gate the plane had already gone"]) expect(acc(t), t).toEqual([]);
    for (const t of ["When you arrived at the hotel?", "Where you live?"]) expect(checkQuestionOrder(ctx(t)), t).toHaveLength(1);
    // got has no verb entry of its own in the bank (only get up / get on): the irregular past list still marks the end of the when-clause
    expect(checkQuestionOrder(buildContext(data([lessonFile(275, [], [{ id: exId(275, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["Ok it", "When we got home the neighbour had fed the rabbit"] } as Exercise])], [vocabFile(bank)])))).toEqual([]);
  });
});
