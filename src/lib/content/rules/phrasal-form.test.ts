// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkPhrasalAccept, checkPhrasalBlank, checkPhrasalOrder } from "./phrasal-form";
import { phrasalEntries } from "./phrasal";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word.replace(/ /g, "-")}`, word, pos: "verb", forms });
const noun = (word: string) => vocabItem({ id: `v-${word}-noun`, word, pos: "noun" });
const BANK = [vb("turn on"), vb("turn off"), vb("pick up"), vb("look for"), vb("look after"), vb("give up", { past: "gave up", pastParticiple: "given up" }), vb("get off", { past: "got off", pastParticiple: "got off" }),
  vb("put on", { past: "put on", pastParticiple: "put on" }), vb("wake up", { past: "woke up", pastParticiple: "woken up" }), vb("look"), vb("put", { past: "put", pastParticiple: "put" }),
  noun("light"), noun("tv"), noun("coat"), noun("bag"), noun("bus"), noun("glasses"), noun("phone"), noun("table"), noun("cup")];
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const ctxOf = (ex: Exercise) => buildContext(data([lessonFile(254, [], [ex])], [vocabFile(BANK)]));
const say = (text: string): Exercise => ({ id: exId(254, "speak"), type: "repeat_after_me", instruction, text });
const translate = (accept: string[]): Exercise => ({ id: exId(254, "write"), type: "translate_th_en", instruction, th: "เปิดไฟหน่อย", accept } as Exercise);
const arrange = (answer: string, accept?: string[]): Exercise => ({ id: exId(254, "write", 2), type: "arrange_words", instruction, words: answer.split(" "), answer, ...(accept ? { accept } : {}) } as Exercise);

describe("phrasalEntries: the phrasal verbs of the bank", () => {
  it("reads every two-word verb entry whose second word is a particle, with its head forms and whether an object may come between", () => {
    const es = phrasalEntries(BANK);
    const by = (w: string) => es.find((e) => e.word === w);
    expect(by("turn on")).toMatchObject({ particle: "on", separable: true });
    expect([...by("turn on")!.heads].sort()).toEqual(["turn", "turned", "turning", "turns"]);
    expect(by("give up")!.heads.has("gave")).toBe(true);
    expect(by("look for")!.separable).toBe(false);
    expect(by("look after")!.separable).toBe(false);
    expect(by("get off")!.separable).toBe(false); // get off the bus / get off it: the particle is a preposition
    expect(by("look")).toBeUndefined();
  });
});

describe("phrasal-object-order (error): a pronoun object goes between the verb and the particle of a separable phrasal verb", () => {
  const run = (t: string) => tags(checkPhrasalOrder(ctxOf(say(t))));
  it("flags turn on it, pick up them, gave up it, put on it at the end", () => {
    for (const t of ["Turn on it, please.", "Can you pick up them?", "Leo gave up it.", "It is cold, so put on it.", "Rose picked up her at five.", "Please wake up him."]) expect(run(t), t).toEqual(["phrasal-object-order:error"]);
  });
  it("is quiet on the right order, on inseparable verbs, on her + noun and on a fronted object", () => {
    for (const t of ["Turn it on, please.", "Can you pick them up?", "Turn on the light.", "Turn the light on.", "Look for it.", "Look after them.", "Get off it at the market.", "Leo picked up her bag.", "What did you put on it?", "Put it on the table.", "I wake up early."]) expect(run(t), t).toEqual([]);
  });
  it("reads every accepted answer, but not a grammar card", () => {
    expect(tags(checkPhrasalOrder(ctxOf(translate(["Turn it on", "Turn on it"]))))).toEqual(["phrasal-object-order:error"]);
    const card = { id: exId(254, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "turn on it ✗", examples: [{ en: "Turn it on.", th: "เปิดมัน" }], structures: ["phrasal-verbs-2"] } as Exercise;
    expect(checkPhrasalOrder(ctxOf(card))).toEqual([]);
  });
});

describe("phrasal-object-accept (error): a typed answer with a separable phrasal verb and a noun object accepts both places of the object", () => {
  const run = (ex: Exercise) => checkPhrasalAccept(ctxOf(ex));
  it("asks for the other order of a noun object (translate_th_en and arrange_words)", () => {
    const out = run(translate(["Turn on the light, please"]));
    expect(tags(out)).toEqual(["phrasal-object-accept:error"]);
    expect(out[0].message).toContain("Turn the light on, please");
    expect(run(translate(["Turn the light on"]))[0].message).toContain("Turn on the light");
    expect(run(translate(["Rose turned off the TV before dinner"]))[0].message).toContain("Rose turned the TV off before dinner");
    expect(tags(run(arrange("Leo picked up his bag")))).toEqual(["phrasal-object-accept:error"]);
  });
  it("is quiet when both orders are there, for a pronoun object, for an inseparable verb and for a verb with no object", () => {
    expect(run(translate(["Turn on the light", "Turn the light on"]))).toEqual([]);
    expect(run(arrange("Leo picked up his bag", ["Leo picked his bag up"]))).toEqual([]);
    expect(run(translate(["Turn it on"]))).toEqual([]);
    expect(run(translate(["Leo is looking for his glasses"]))).toEqual([]);
    expect(run(translate(["I wake up early"]))).toEqual([]);
    expect(run(translate(["Put the cup on the table"]))).toEqual([]);
  });
});

describe("phrasal-blank (warning): a typed blank right before a particle with no object after it, where two taught phrasal verbs fit", () => {
  const bank = [...BANK, vb("get up", { past: "got up", pastParticiple: "got up" }), vb("take off", { past: "took off", pastParticiple: "taken off" })];
  const blank = (day: number, text: string, answer: string[]): Exercise => ({ id: exId(day, "write", 3), type: "fill_blank", instruction, text, answer } as Exercise);
  const go = (ex: Exercise, day: number) => checkPhrasalBlank(buildContext(data([lessonFile(day, ["v-wake-up", "v-get-up", "v-take-off", "v-get-off", "v-turn-off", "v-pick-up", "v-give-up"], [ex])], [vocabFile(bank)])));
  it("warns for \"Yesterday I ___ up late\" (woke and got are both right)", () => {
    const out = go(blank(259, "Yesterday I ___ up late. Then my bike broke down.", ["woke"]), 259);
    expect(out.map((p) => `${p.rule}:${p.severity}`)).toEqual(["phrasal-blank:warning"]);
    expect(out[0].message).toContain("got");
  });
  it("is quiet when the Thai instruction names the meaning (d048: ลุกจากเตียง) and for a verb whose examples always have an object (write down)", () => {
    const hinted = { ...blank(48, "She ___ up early every day.", ["gets"]), instruction: { th: "เติมกริยา 'ลุกจากเตียง' ให้ถูกรูป" } } as Exercise;
    const withGloss = [...bank.filter((i) => i.id !== "v-get-up"), { ...vb("get up", { past: "got up", pastParticiple: "got up" }), th: "ลุกจากเตียง", examples: [{ en: "I get up early.", th: "ฉันตื่นเช้า" }] }];
    expect(checkPhrasalBlank(buildContext(data([lessonFile(48, ["v-wake-up", "v-get-up"], [hinted])], [vocabFile(withGloss)])))).toEqual([]);
    const wd = [...bank, { ...vb("write down", { past: "wrote down" }), examples: [{ en: "Write the date down.", th: "จด" }, { en: "Nan writes down every date.", th: "จด" }] }, { ...vb("break down", { past: "broke down" }), examples: [{ en: "The car broke down.", th: "เสีย" }] }];
    expect(checkPhrasalBlank(buildContext(data([lessonFile(259, ["v-write-down", "v-break-down"], [blank(259, "My bike ___ down in the rain.", ["broke"])])], [vocabFile(wd)])))).toEqual([]);
  });
  it("is quiet when an object follows the particle, when only one taught verb fits, and for a blank that is the particle itself", () => {
    expect(go(blank(259, "Yesterday I ___ off the bus far from school.", ["got"]), 259)).toEqual([]);
    expect(go(blank(259, "Can you turn ___ the light?", ["on"]), 259)).toEqual([]);
    expect(go(blank(259, "Leo ___ up the phone.", ["picked"]), 259)).toEqual([]);
  });
});


describe("phrasal-object-accept: two objects joined by and are one object (review PR 110, the second time the rule removed correct answers)", () => {
  const run = (ex: Exercise) => checkPhrasalAccept(ctxOf(ex));
  it("moves the whole 'NP and NP' and never asks for 'take your belt off and your jacket'", () => {
    const out = run(translate(["Please put on your coat and your glasses"]));
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("Please put your coat and your glasses on");
    expect(out[0].message).not.toContain("put your coat on and");
    expect(run(translate(["Please put on your coat and your glasses", "Please put your coat and your glasses on"]))).toEqual([]);
    expect(run(translate(["Put on your coat and glasses", "Put your coat and glasses on"]))).toEqual([]);
    expect(run(translate(["Put on your coat and glasses please", "Put your coat and glasses on please"]))).toEqual([]);
    // and + a verb is a second clause, not a second object (d270-write-04)
    expect(run(translate(["I picked up my bag and put on my coat", "I picked my bag up and put on my coat", "I picked up my bag and put my coat on", "I picked my bag up and put my coat on"]))).toEqual([]);
  });
});
