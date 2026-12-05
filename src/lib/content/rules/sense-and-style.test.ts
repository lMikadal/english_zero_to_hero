// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkButComma, checkFirstDeterminer, checkPosSense, checkSampleCopiesModel, checkThaiSynonymAccept, checkUseInSentenceCopy } from "./sense-and-style";
import { structuresIn } from "./structure-not-yet";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const w = (word: string, pos: string, id = `v-${word}`) => vocabItem({ id, word, pos });
const BANK = [w("excuse", "verb"), w("show", "verb"), w("rain", "noun"), w("rain", "verb", "v-rain-verb"), w("walk", "verb"), w("school", "noun"), w("magic", "adjective"), w("repair", "verb"),
  w("surprising", "adjective"), w("frightened", "adjective"), w("frightening", "adjective"), w("big", "adjective")];
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const say = (text: string, day = 214): Exercise => ({ id: exId(day, "speak"), type: "repeat_after_me", instruction, text });
const ctxOf = (ex: Exercise, day = 214, vocab: string[] = []) => buildContext(data([lessonFile(day, vocab, [ex])], [vocabFile(BANK)]));

describe("pos-sense (warning): a bank word that is only a verb, used as a noun", () => {
  const run = (t: string) => tags(checkPosSense(ctxOf(say(t))));
  it("flags the verb-only word after a determiner or a possessive (+ one adjective or noun modifier)", () => {
    for (const t of ["I can't repair your excuses!", "It was a surprising show.", "Leo is at the school show.", "He has a magic show."]) expect(run(t), t).toEqual(["pos-sense:warning"]);
  });
  it("is quiet on the verb use, on a word that also has a noun entry, and on the transparent nouns of the allowlist", () => {
    for (const t of ["Excuse me.", "Show me the map.", "The rain is heavy.", "I go for a walk.", "Ray can repair the bike.", "They show the film."]) expect(run(t), t).toEqual([]);
  });
  it("reads the plural of a noun entry as that noun: the leaves (leaf) is not the verb leave", () => {
    const bank = [w("leave", "verb"), vocabItem({ id: "v-leaf", word: "leaf", pos: "noun", forms: { plural: "leaves" } })];
    const ctx = buildContext(data([lessonFile(226, [], [say("The leaves are picked by hand.", 226)])], [vocabFile(bank)]));
    expect(checkPosSense(ctx)).toEqual([]);
    const noLeaf = buildContext(data([lessonFile(226, [], [say("The leaves are picked by hand.", 226)])], [vocabFile([w("leave", "verb")])]));
    expect(tags(checkPosSense(noLeaf))).toEqual(["pos-sense:warning"]);
  });
});

describe("but-comma (warning): but + subject + verb without a comma, in a card and in the first accepted answer", () => {
  const card = (bodyTh: string, examples: string[]): Exercise => ({ id: exId(206, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh, examples: examples.map((en) => ({ en, th: "ข" })), structures: ["but"] });
  const tr = (accept: string[]): Exercise => ({ id: exId(206, "write"), type: "translate_th_en", instruction, th: "ก", accept });
  const run = (ex: Exercise) => tags(checkButComma(ctxOf(ex, 206)));
  it("reads the ✓ side of a card pair, card examples and accept[0]", () => {
    expect(run(card("ผิดบ่อย: The hotel is small but it clean ✗ → The hotel is small but it is clean ✓", ["I like tea, but I do not like coffee."]))).toEqual(["but-comma:warning"]);
    expect(run(card("ผิดบ่อย: The hotel is small, but it clean ✗ → The hotel is small, but it is clean ✓", ["The hotel is small but clean."]))).toEqual([]);
    expect(run(card("ข", ["I like tea but I do not like coffee."]))).toEqual(["but-comma:warning"]);
    expect(run(tr(["The train is cheap but it is slow", "The train is cheap, but it is slow"]))).toEqual(["but-comma:warning"]);
    expect(run(tr(["The train is cheap, but it is slow", "The train is cheap but it is slow"]))).toEqual([]);
    expect(run(tr(["The train is cheap but slow"]))).toEqual([]);
  });
});

describe("reported speech is a grammar-not-yet gate since weeks 41-42 (reported-statements 288), not a rule of this file", () => {
  it("told me a story and told me to are not structure-not-yet warnings (told + person + to is a grammar-not-yet gate since week 43)", () => {
    const h = { nouns: new Set<string>(), adjectives: new Set<string>(), participles: new Set<string>() };
    const ids = (s: string) => structuresIn(s, h).map((d) => d.id);
    expect(ids("Ann told me an embarrassing story.")).toEqual([]);
    // told + person + to was a structure-not-yet detector from week 39b; since week 43 it is the ERROR gate "reported-commands" (296) of grammar-not-yet
    expect(ids("Dan told him to rest.")).toEqual([]);
  });
});

describe("thai-synonym-accept (warning): กลัว accepts every taught word of afraid / scared / frightened", () => {
  const tr = (th: string, accept: string[]): Exercise => ({ id: exId(216, "write"), type: "translate_th_en", instruction, th, accept });
  const run = (th: string, accept: string[], vocab = ["v-frightened", "v-frightening"]) => tags(checkThaiSynonymAccept(ctxOf(tr(th, accept), 216, vocab)));
  it("asks for the taught synonyms that are missing", () => {
    expect(run("ลีโอกลัว", ["Leo was afraid"])).toEqual(["thai-synonym-accept:warning"]);
    expect(run("ลีโอกลัว", ["Leo was afraid", "Leo was frightened"])).toEqual([]);
    expect(run("ลีโอกลัว", ["Leo was afraid"], [])).toEqual([]); // frightened is not taught yet: nothing to demand
  });
  it("น่ากลัว / น่าหวาดกลัว is the -ing side and is not this family; a Thai without กลัว is not read", () => {
    expect(run("พายุน่ากลัว", ["The storm was scary"])).toEqual([]);
    expect(run("ลีโอเหนื่อย", ["Leo was tired"])).toEqual([]);
  });
});

describe("first-determiner (warning): the / my / his ... first while first is only an adverb entry", () => {
  const firstAdv = vocabItem({ id: "v-first", word: "first", pos: "adverb" });
  const run = (t: string, bank = [firstAdv]) => tags(checkFirstDeterminer(buildContext(data([lessonFile(227, [], [say(t, 227)])], [vocabFile(bank)]))));
  it("flags first after a determiner or a possessive", () => {
    for (const t of ["Leo cooks for the first time.", "It is my first day.", "Their first song is good."]) expect(run(t), t).toEqual(["first-determiner:warning"]);
  });
  it("is quiet on the adverb, and once first has a determiner (or adjective) entry", () => {
    for (const t of ["First the leaves are picked.", "First, heat the oil.", "Leo went first."]) expect(run(t), t).toEqual([]);
    expect(run("It is my first day.", [firstAdv, vocabItem({ id: "v-first-determiner", word: "first", pos: "determiner" })])).toEqual([]);
  });
});

describe("use-in-sentence-copy (warning): a use_in_sentence sample that repeats another sentence of the same lesson", () => {
  const uis = (samples: string[]): Exercise => ({ id: exId(226, "write", 5), type: "use_in_sentence", instruction, vocabId: "v-first", prompt: "เขียนหนึ่งประโยค", samples: samples.map((en) => ({ en, th: "ไทย" })) } as Exercise);
  const arrange: Exercise = { id: exId(226, "write", 2), type: "arrange_words", instruction, words: ["First", "the", "leaves", "are", "picked", "by", "hand"], answer: "First the leaves are picked by hand" } as Exercise;
  const listen = say("Mali: First the leaves are picked by hand. Then they are heated.", 226);
  const run = (samples: string[]) => tags(checkUseInSentenceCopy(buildContext(data([lessonFile(226, [], [listen, arrange, uis(samples)])], [vocabFile([])]))));
  it("flags a sample equal (case and punctuation aside) to a sentence of another exercise", () => {
    expect(run(["First the leaves are picked by hand.", "First the rice is washed in water."])).toEqual(["use-in-sentence-copy:warning"]);
    expect(run(["first, the leaves are picked by hand!"])).toEqual(["use-in-sentence-copy:warning"]);
  });
  it("is quiet when every sample is new", () => {
    expect(run(["First the rice is washed in water.", "First the oranges are washed by a machine."])).toEqual([]);
  });
});


describe("sample-copies-model (error): a speaking sample answer or a use_in_sentence sample that repeats a model text of the lesson (review PR 110)", () => {
  const MODEL = "And now, the news. There was a small fire in a cafe. Nobody was hurt.";
  const listen: Exercise = { id: exId(280, "listen"), type: "listen_choose", instruction, audioText: MODEL, question: { en: "Q?", th: "ก" }, choices: ["a", "b"], answer: 0 };
  const speak = (sampleAnswer: string): Exercise => ({ id: exId(280, "speak"), type: "speak_answer", instruction, prompt: "Tell the news.", sampleAnswer, keywords: ["news"] });
  const run = (ex: Exercise) => tags(checkSampleCopiesModel(buildContext(data([lessonFile(280, [], [listen, ex])], [vocabFile(BANK)]))));
  it("flags a sample answer equal to an audio or reading text (case, punctuation and spaces ignored)", () => {
    expect(run(speak(MODEL))).toEqual(["sample-copies-model:error"]);
    expect(run(speak("and now the news there was a small fire in a cafe nobody was hurt"))).toEqual(["sample-copies-model:error"]);
  });
  it("is quiet for a different story, and before day 271 (days 9, 97, 209, 270 repeat the model on purpose)", () => {
    expect(run(speak("And now, the news. There was a small fire in a shop. Nobody was hurt."))).toEqual([]);
    expect(checkSampleCopiesModel(buildContext(data([lessonFile(280, [], [listen, speak(MODEL)])], [vocabFile(BANK)])), 281)).toEqual([]);
  });
});

describe("pos-sense (review PR 118): a noun-only word used as a third-person verb after he / she / it / a name", () => {
  const nounOnly = (w: string) => vocabItem({ id: `v-${w}`, word: w, pos: "noun", examples: ["x"] });
  const run = (t: string) => checkPosSense(buildContext(data([lessonFile(302, [], [{ id: exId(302, "speak"), type: "repeat_after_me", instruction, text: t }])], [vocabFile([nounOnly("change"), nounOnly("rain"), vocabItem({ id: "v-work", word: "work", pos: "verb", examples: ["x"] })])]))).map((p) => p.rule);
  it("warns on it / he / a name + noun-only word + -s", () => {
    for (const t of ["It changes very fast.", "Leo changes his shoes."]) expect(run(t), t).toEqual(["pos-sense"]);
  });
  it("is quiet on a verb entry and on the plural noun", () => {
    for (const t of ["He works here.", "He has two changes of clothes."]) expect(run(t), t).toEqual([]);
  });
});

describe("pos-sense (week 49): have / get + a noun phrase + a participle is the causative, not a noun compound", () => {
  const bank = [w("cut", "verb"), w("repair", "verb"), vocabItem({ id: "v-hair", word: "hair", pos: "noun", examples: ["x"] }), vocabItem({ id: "v-phone", word: "phone", pos: "noun", examples: ["x"] })];
  const run = (t: string) => tags(checkPosSense(buildContext(data([lessonFile(337, [], [say(t, 337)])], [vocabFile(bank)]))));
  it("is quiet on I had my hair cut / We got the phone repaired", () => {
    for (const t of ["I had my hair cut at the hairdresser's.", "She has her hair cut every month.", "We got the phone repaired.", "Are you getting your hair cut?"]) expect(run(t), t).toEqual([]);
  });
  it("still warns on the noun use without have / get", () => {
    expect(run("I like my hair cut.")).toEqual(["pos-sense:warning"]);
  });
});
