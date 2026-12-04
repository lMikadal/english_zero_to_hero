// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkForTo } from "./linking-form";
import { checkItAdjToAccept, checkItAdjToForm, itAdjToVariants } from "./it-adj-to-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
const adj = (word: string) => vocabItem({ id: `v-${word}`, word, pos: "adjective" });
const BANK = [vb("learn"), vb("save"), vb("sort"), vb("recycle"), vb("speak", { past: "spoke", pastParticiple: "spoken" }), vb("work"), vocabItem({ id: "v-work-noun", word: "work", pos: "noun" }), vb("swim", { past: "swam", pastParticiple: "swum" }),
  adj("easy"), adj("important"), adj("difficult"), adj("necessary"), adj("hot"), adj("nice")];
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const say = (text: string, day = 310): Exercise => ({ id: exId(day, "speak"), type: "repeat_after_me", instruction, text });
const tr = (th: string, accept: string[], day = 310): Exercise => ({ id: exId(day, "write"), type: "translate_th_en", instruction, th, accept });
const ctxOf = (ex: Exercise, day = 310) => buildContext(data([lessonFile(day, [], [ex])], [vocabFile(BANK)]));

describe("it-adj-to-form (error): It is + adjective needs to before the verb, and the sentence needs its It", () => {
  const run = (t: string) => tags(checkItAdjToForm(ctxOf(say(t))));
  it("is an error on a bare verb after the adjective (It is easy learn) and on a sentence that drops It (Is important to ...)", () => {
    for (const t of ["It is easy learn English.", "It's important recycle plastic.", "It is difficult for me speak English.", "It was not easy sort the rubbish.", "Is important to save water.", "Is very easy to recycle glass."]) expect(run(t), t).toEqual(["it-adj-to-form:error"]);
  });
  it("is quiet on the right forms, a question, a noun after the adjective and old patterns", () => {
    for (const t of ["It is easy to learn English.", "Is it easy to learn English?", "It is important for children to learn.", "It is easy work.", "It was hard work, but it was fun.", "It is hot today.", "Is it important?", "It is nice to meet you.", "It is time to go.", "Learning English is easy.", "Swimming is easy."]) expect(run(t), t).toEqual([]);
  });
  it("leaves It is important for to ... to for-to (one report, not two)", () => {
    expect(tags(checkForTo(ctxOf(say("It is important for to recycle plastic."))))).toEqual(["for-to:error"]);
    expect(run("It is important for to recycle plastic.")).toEqual([]);
  });
  it("does not read a grammar card (it shows the wrong form on purpose)", () => {
    const card: Exercise = { id: exId(310, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ผิดบ่อย: It is easy learn ✗ → It is easy to learn ✓", examples: [{ en: "It is easy to learn English.", th: "ข" }], structures: ["it-adj-to"] };
    expect(tags(checkItAdjToForm(ctxOf(card)))).toEqual([]);
  });
});

describe("it-adj-to-accept (error): an accepted It is + adjective + to answer must also accept the -ing subject, and the other way round", () => {
  const run = (accept: string[]) => tags(checkItAdjToAccept(ctxOf(tr("การประหยัดน้ำเป็นเรื่องสำคัญ", accept))));
  const msg = (accept: string[]) => checkItAdjToAccept(ctxOf(tr("การประหยัดน้ำเป็นเรื่องสำคัญ", accept))).map((p) => p.message).join(" ");
  it("builds the variants both ways (keeps not / very and for + person)", () => {
    const verbs = new Map([["save", "saving"], ["sort", "sorting"], ["recycle", "recycling"]]);
    expect(itAdjToVariants("It is important to save water", verbs, new Set(["important"]))).toEqual(["Saving water is important"]);
    expect(itAdjToVariants("It's very easy for me to sort rubbish", verbs, new Set(["easy"]))).toEqual(["Sorting rubbish is very easy for me"]);
    expect(itAdjToVariants("Recycling glass is not difficult", verbs, new Set(["difficult"]))).toEqual(["It is not difficult to recycle glass"]);
    expect(itAdjToVariants("It is time to save water", verbs, new Set(["important"]))).toEqual([]);
  });
  it("asks for the missing form", () => {
    expect(run(["It is important to save water"])).toEqual(["it-adj-to-accept:error"]);
    expect(msg(["It is important to save water"])).toContain('"Saving water is important"');
    expect(msg(["Saving water is important"])).toContain('"It is important to save water"');
  });
  it("is quiet when both forms are accepted, and on other sentences", () => {
    expect(run(["It is important to save water", "Saving water is important"])).toEqual([]);
    expect(run(["We save water every day"])).toEqual([]);
  });
});
