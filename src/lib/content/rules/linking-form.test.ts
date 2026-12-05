// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkAlthoughBut, checkDespiteAccept, checkDespiteForm, checkForTo, checkHoweverAccept, checkHoweverPunctuation, checkPurposeAccept, checkSoThatTo, checkTtsSymbols, checkTurnOpensHowever } from "./linking-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
const BANK = [vb("buy", { past: "bought", pastParticiple: "bought" }), vb("protect"), vb("save"), vb("get", { past: "got", pastParticiple: "got" }), vb("want"), vb("learn"), vb("go", { past: "went", pastParticiple: "gone" }), vb("call"), vb("charge"), vb("use"), vb("remember"), vb("live"), vb("rain"), vb("come", { past: "came", pastParticiple: "come" })];
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const say = (text: string, day = 303): Exercise => ({ id: exId(day, "speak"), type: "repeat_after_me", instruction, text });
const tr = (th: string, accept: string[], day = 303): Exercise => ({ id: exId(day, "write"), type: "translate_th_en", instruction, th, accept });
const ctxOf = (ex: Exercise, day = 303) => buildContext(data([lessonFile(day, [], [ex])], [vocabFile(BANK)]));

describe("although-but (error): although and but in the same sentence (the Thai trap แม้ว่า ... แต่ ...)", () => {
  const run = (t: string) => tags(checkAlthoughBut(ctxOf(say(t))));
  it("is an error when one sentence has both although / even though and but", () => {
    for (const t of ["Although it was late, but we went out.", "Although the app is free, but it has many adverts.", "Even though Ray is seventy, but he can use a smartphone.", "Although I was tired but I worked."]) expect(run(t), t).toEqual(["although-but:error"]);
  });
  it("is quiet on although alone, on but alone and on two sentences", () => {
    for (const t of ["Although it was late, we went out.", "It was late, but we went out.", "Although it was late, we went out. But Leo stayed home.", "We went out, although it was late."]) expect(run(t), t).toEqual([]);
  });
  it("does not read a grammar card (it shows the wrong form on purpose)", () => {
    const card: Exercise = { id: exId(302, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ผิดบ่อย: Although it rained, but we went ✗ → Although it rained, we went ✓", examples: [{ en: "Although it rained, we went out.", th: "ข" }], structures: ["although-however"] };
    expect(tags(checkAlthoughBut(ctxOf(card, 302)))).toEqual([]);
  });
});

describe("however-punctuation (warning): however that links two sentences needs a full stop or a semicolon before it and a comma after it", () => {
  const run = (t: string) => tags(checkHoweverPunctuation(ctxOf(say(t))));
  it("warns when however joins two clauses with no punctuation or only a comma before it, or opens a sentence with no comma", () => {
    for (const t of ["It was raining however we went out.", "The app is free, however it has adverts.", "However we went out.", "The phone is old however it works well."]) expect(run(t), t).toEqual(["however-punctuation:warning"]);
  });
  it("is quiet on the punctuated forms and on however + an adjective / adverb (no matter how)", () => {
    for (const t of ["It was raining. However, we went out.", "It was raining; however, we went out.", "The app, however, is free.", "The app is free. It has adverts, however.", "However hard I try, I forget my password.", "However much you pay, check the reviews."]) expect(run(t), t).toEqual([]);
  });
});

describe("so-that-to and for-to (error): purpose with so that + a clause and to + verb", () => {
  it("so that + to / a bare verb is an error", () => {
    for (const t of ["I saved money so that to buy a bike.", "Use a strong password so that protect your account."]) expect(tags(checkSoThatTo(ctxOf(say(t)))), t).toEqual(["so-that-to:error"]);
    for (const t of ["I saved money so that I could buy a bike.", "Use a strong password so that nobody can open your account.", "So that's why.", "It rained, so that day we stayed home."]) expect(tags(checkSoThatTo(ctxOf(say(t)))), t).toEqual([]);
  });
  it("for to + verb is an error (the Thai เพื่อ read as for)", () => {
    for (const t of ["I went to the shop for to buy milk.", "He uses the app for to learn English.", "We left early in order for to get a seat."]) expect(tags(checkForTo(ctxOf(say(t)))), t).toEqual(["for-to:error"]);
    for (const t of ["I went to the shop to buy milk.", "This app is for learning English.", "I waited for two hours.", "This is for you, to keep."]) expect(tags(checkForTo(ctxOf(say(t)))), t).toEqual([]);
  });
});

describe("purpose-accept (error): a Thai เพื่อ answer with to + verb must also accept in order to, and the other way round", () => {
  const run = (th: string, accept: string[]) => tags(checkPurposeAccept(ctxOf(tr(th, accept))));
  const msg = (th: string, accept: string[]) => checkPurposeAccept(ctxOf(tr(th, accept))).map((p) => p.message).join(" ");
  it("asks for in order to when only to is accepted, and for to when only in order to is accepted", () => {
    expect(run("ฉันไปร้านเพื่อซื้อนม", ["I went to the shop to buy milk"])).toEqual(["purpose-accept:error"]);
    expect(msg("ฉันไปร้านเพื่อซื้อนม", ["I went to the shop to buy milk"])).toContain('"I went to the shop in order to buy milk"');
    expect(msg("ฉันไปร้านเพื่อซื้อนม", ["I went to the shop in order to buy milk"])).toContain('"I went to the shop to buy milk"');
  });
  it("is quiet when both are accepted, when the Thai has no เพื่อ, and when to follows a verb that takes to (want to, need to)", () => {
    expect(run("ฉันไปร้านเพื่อซื้อนม", ["I went to the shop to buy milk", "I went to the shop in order to buy milk"])).toEqual([]);
    expect(run("ฉันอยากซื้อนม", ["I want to buy milk"])).toEqual([]);
    expect(run("ฉันใช้แอปเพื่อเรียนภาษาอังกฤษ", ["I use an app to learn English", "I use an app in order to learn English", "I use an app so that I can learn English"])).toEqual([]);
    expect(run("เขาโทรมาเพื่อบอกว่าเขาจะมาสาย", ["He called to say that he would be late", "He called in order to say that he would be late"])).toEqual([]);
  });
});

describe("however-punctuation (week 44 first use): a mention of the word is not a linking however", () => {
  const run = (t: string) => tags(checkHoweverPunctuation(ctxOf(say(t))));
  it("is quiet on a capital However in the middle of a sentence (the word named in an instruction) and on the word alone", () => {
    for (const t of ["Use although once and However once.", "Use although or However, and to or so that.", "However", "Write However at the start."]) expect(run(t), t).toEqual([]);
  });
});

describe("however-accept (error): a แม้ว่า / ถึงแม้ item that accepts ', but' must accept '. However,' and the other way round", () => {
  const run = (th: string, accept: string[]) => tags(checkHoweverAccept(ctxOf(tr(th, accept))));
  it("asks for the other form", () => {
    expect(run("แม้ว่าเรย์จะเหนื่อย แต่เขาก็ทำงาน", ["Although Ray is tired, he works", "Ray is tired, but he works"])).toEqual(["however-accept:error"]);
    expect(run("แม้ว่าเรย์จะเหนื่อย แต่เขาก็ทำงาน", ["Although Ray is tired, he works", "Ray is tired. However, he works"])).toEqual(["however-accept:error"]);
    expect(checkHoweverAccept(ctxOf(tr("ถึงแม้เรย์จะเหนื่อย แต่เขาก็ทำงาน", ["Ray is tired, but he works"])))[0].message).toContain('"Ray is tired. However, he works"');
  });
  it("is quiet when both are accepted and when the Thai has no แม้ว่า / ถึงแม้", () => {
    expect(run("แม้ว่าเรย์จะเหนื่อย แต่เขาก็ทำงาน", ["Ray is tired, but he works", "Ray is tired. However, he works"])).toEqual([]);
    expect(run("เรย์เหนื่อย แต่เขาก็ทำงาน", ["Ray is tired, but he works"])).toEqual([]);
  });
});

describe("tts-symbols (warning): a symbol in a text that is read aloud", () => {
  const run = (ex: Exercise) => tags(checkTtsSymbols(ctxOf(ex)));
  it("warns on # @ & % in a dictation, a shadowing line or a repeat text", () => {
    expect(run({ id: exId(303, "listen"), type: "dictation", instruction, audioText: "Use a symbol like # in it." })).toEqual(["tts-symbols:warning"]);
    expect(run({ id: exId(303, "speak"), type: "shadowing", instruction, lines: ["Fish & chips.", "It is 50% off."] })).toEqual(["tts-symbols:warning"]);
    expect(run(say("My email has an @ in it."))).toEqual(["tts-symbols:warning"]);
  });
  it("is quiet on ordinary text and on a translation (not read aloud)", () => {
    expect(run(say("Use letters, numbers and a symbol."))).toEqual([]);
    expect(run(tr("ก", ["Use # in it"]))).toEqual([]);
  });
});

describe("turn-opens-however (warning): a dialogue turn that starts with However, right after another speaker", () => {
  const run = (ex: Exercise) => tags(checkTurnOpensHowever(ctxOf(ex)));
  it("warns on a labelled turn and on a roleplay line that open with However,", () => {
    expect(run(say("Rose: The machine is great. Dan: However, we must connect it first!"))).toEqual(["turn-opens-however:warning"]);
    const role: Exercise = { id: exId(306, "speak"), type: "roleplay", instruction, scenario: { en: "a", th: "ก" }, aiRole: "x", goals: [{ en: "a", th: "ก" }],
      turns: [{ partner: { en: "Hello. Is it good?", th: "ก" }, sample: { en: "However, it is expensive.", th: "ก" } }, { partner: { en: "OK.", th: "ก" }, sample: { en: "Yes.", th: "ก" } }, { partner: { en: "Bye.", th: "ก" }, sample: { en: "Bye.", th: "ก" } }] };
    expect(run(role)).toEqual(["turn-opens-however:warning"]);
  });
  it("is quiet when the same speaker goes on, and in a text with no speakers", () => {
    expect(run(say("Nan: My camera is old. However, I love it."))).toEqual([]);
    expect(run(say("The app is free. However, it has advertisements."))).toEqual([]);
    expect(run(say("Leo: Look! Ray: Nice. Leo: However, it is expensive."))).toEqual(["turn-opens-however:warning"]);
  });
});

describe("despite-form (error): despite / in spite of take a noun or -ing, never of after despite, never a clause", () => {
  const run = (t: string) => tags(checkDespiteForm(ctxOf(say(t, 309), 309)));
  it("is an error on despite of, in spite without of, and despite / in spite of + a clause", () => {
    for (const t of ["Despite of the rain, we went out.", "In spite the rain, we went out.", "Despite it was raining, we went out.", "We went out despite it rained.", "In spite of the weather was bad, they came.",
      "Despite Leo was tired, he helped.", "Despite we live near the river, we never swim.", "We went out in spite of it was late.", "Despite the river is dirty, people swim in it."]) expect(run(t), t).toEqual(["despite-form:error"]);
  });
  it("is quiet on despite / in spite of + a noun phrase or -ing, on the fact that, and on an object pronoun", () => {
    for (const t of ["Despite the rain, we went out.", "In spite of the rain, we went out.", "Despite being tired, Leo helped.", "Despite the fact that it was raining, we went out.", "Despite this, we went out.",
      "We went out despite the bad weather.", "In spite of everything, Ray was happy.", "Despite the heat, Ray walks every day.", "We came despite it.", "Despite the hot weather, many people came."]) expect(run(t), t).toEqual([]);
  });
  it("does not read a grammar card (it shows the wrong form on purpose)", () => {
    const card: Exercise = { id: exId(309, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ผิดบ่อย: Despite of the rain ✗ → Despite the rain ✓", examples: [{ en: "Despite the rain, we went out.", th: "ข" }], structures: ["despite"] };
    expect(tags(checkDespiteForm(ctxOf(card, 309)))).toEqual([]);
  });
});

describe("despite-accept (error): an accepted answer with despite must also accept in spite of, and the other way round", () => {
  const run = (accept: string[]) => tags(checkDespiteAccept(ctxOf(tr("ถึงแม้ฝนจะตก เราก็ออกไปข้างนอก", accept, 309), 309)));
  const msg = (accept: string[]) => checkDespiteAccept(ctxOf(tr("ถึงแม้ฝนจะตก เราก็ออกไปข้างนอก", accept, 309), 309)).map((p) => p.message).join(" ");
  it("asks for the other preposition, at the start and in the middle", () => {
    expect(run(["Despite the rain, we went out"])).toEqual(["despite-accept:error"]);
    expect(msg(["Despite the rain, we went out"])).toContain('"In spite of the rain, we went out"');
    expect(msg(["We went out in spite of the rain"])).toContain('"We went out despite the rain"');
  });
  it("is quiet when both are accepted and when neither is used", () => {
    expect(run(["Despite the rain, we went out", "In spite of the rain, we went out", "We went out despite the rain", "We went out in spite of the rain"])).toEqual([]);
    expect(run(["Although it rained, we went out"])).toEqual([]);
  });
});
