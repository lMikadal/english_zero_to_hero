// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkAsAsForm, checkBothEitherForm, checkMakeDoForm, checkPassiveForm, checkPassiveVagueAgent, MAKE_DO } from "./collocation-forms";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
const BANK = [vb("make", { past: "made", pastParticiple: "made" }), vb("do", { past: "did", pastParticiple: "done" }), vb("grow", { past: "grew", pastParticiple: "grown" }), vb("write", { past: "wrote", pastParticiple: "written" }),
  vb("eat", { past: "ate", pastParticiple: "eaten" }), vb("sell", { past: "sold", pastParticiple: "sold" }), vb("open"), vb("speak", { past: "spoke", pastParticiple: "spoken" }), vb("build", { past: "built", pastParticiple: "built" }), vb("bear", { past: "bore", pastParticiple: "born" }), vb("find", { past: "found", pastParticiple: "found" }),
  vocabItem({ id: "v-open-adjective", word: "open", pos: "adjective", forms: { gradable: "no" } }), vocabItem({ id: "v-tall", word: "tall", pos: "adjective", forms: { comparative: "taller", superlative: "tallest" } }), vocabItem({ id: "v-big", word: "big", pos: "adjective", forms: { comparative: "bigger", superlative: "biggest" } })];
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const ctxOf = (text: string) => buildContext(data([lessonFile(225, [], [{ id: exId(225, "speak"), type: "repeat_after_me", instruction, text } as Exercise])], [vocabFile(BANK)]));

describe("make-do-form (error): make and do swapped, from one shared table", () => {
  const run = (t: string) => tags(checkMakeDoForm(ctxOf(t)));
  it("has the taught collocations on the right side of the table", () => {
    for (const n of ["mistake", "bed", "decision", "cake", "noise"]) expect(MAKE_DO.make, n).toContain(n);
    for (const n of ["homework", "housework", "dishes", "laundry", "shopping"]) expect(MAKE_DO.do, n).toContain(n);
  });
  it("flags the swapped verb", () => {
    for (const t of ["I did a mistake.", "Leo makes his homework every day.", "She is doing the bed.", "Rose made the dishes.", "Do not do noise.", "We made the shopping.", "He does a big mistake.", "I must make my homework."]) expect(run(t), t).toEqual(["make-do-form:error"]);
  });
  it("is quiet on the right pairs, on questions with do, and on other objects", () => {
    for (const t of ["I made a mistake.", "Leo does his homework.", "Did you make a mistake?", "Do you make your bed?", "What did Leo make?", "Does Rose make the cake?", "I do the dishes and make the bed.", "Make a list and do the shopping.", "The homework is easy.", "What does Leo do before dinner?", "What do the friends do in the garden?", "What does Ray do after lunch?"]) expect(run(t), t).toEqual([]);
  });
});

describe("both-either-form (error)", () => {
  const run = (t: string) => tags(checkBothEitherForm(ctxOf(t)));
  it("flags both ... or, neither ... or, either ... nor and neither with a negative verb", () => {
    for (const t of ["Both Leo or Ann like chess.", "Neither Dan or Rose is tired.", "You can have either tea nor coffee.", "Neither Leo nor Ann doesn't like fish.", "Neither of them is not ready."]) expect(run(t), t).toEqual(["both-either-form:error"]);
  });
  it("is quiet on the right forms", () => {
    for (const t of ["Both Leo and Ann like chess.", "Neither Dan nor Rose is tired.", "You can have either tea or coffee.", "I do not like either.", "Both are good, or we can ask Ray.", "I like both.", "Neither is cheap."]) expect(run(t), t).toEqual([]);
  });
});

describe("as-as-form (error)", () => {
  const run = (t: string) => tags(checkAsAsForm(ctxOf(t)));
  it("flags as ... than and a comparative inside as ... as", () => {
    for (const t of ["Leo is as tall than Ann.", "Leo is as taller as Ann.", "The train is not as more expensive as the plane.", "It is as bigger as a car."]) expect(run(t), t).toEqual(["as-as-form:error"]);
    for (const t of ["Leo is as tall as Ann.", "Leo is taller than Ann.", "The train is not as expensive as the plane.", "He works as a teacher and earns more than Dan."]) expect(run(t), t).toEqual([]);
  });
});

describe("passive-form (error) and passive-missing-be (warning)", () => {
  const run = (t: string) => tags(checkPassiveForm(ctxOf(t)));
  it("flags be + a base or past form where the participle differs, and is been", () => {
    for (const t of ["Rice is grow in Thailand.", "The letters are wrote by Rose.", "Rice is ate every day.", "English is spoke here.", "The cake is been made.", "The book was wrote in 1900."]) expect(run(t), t).toEqual(["passive-form:error"]);
  });
  it("week 34: flags the past passive with the past or base form where the participle differs, and was / were been", () => {
    for (const t of ["The book was wrote in 1900.", "The houses were build by farmers.", "The bridge was build two centuries ago.", "Rice was grew here.", "The letter was been written.", "The houses were been sold.", "The cake was not ate."]) expect(run(t), t).toEqual(["passive-form:error"]);
    for (const t of ["The bridge was built two centuries ago.", "The houses were built by farmers.", "Mali was born in Chiang Mai.", "The book was written in 1900.", "The cat was found in the park.", "Leo found the cat.", "It was open.", "Was the bridge built by a king?"]) expect(run(t), t).toEqual([]);
  });
  it("flags a passive with no be as a warning", () => {
    for (const t of ["Rice grown in Thailand.", "English spoken here."]) expect(run(t), t).toEqual(["passive-missing-be:warning"]);
  });
  it("is quiet on correct passives, on be + adjective and on the active", () => {
    for (const t of ["Rice is grown in Thailand.", "The letters are written by Rose.", "The shop is open.", "They grow rice in Thailand.", "Rose wrote the letters.", "It has grown a lot.", "I have eaten.", "Is Leo making a cake?", "The door is made of wood.", "Cars are sold here.", "I am Rose.", "___ Leo ever flown?"]) expect(run(t), t).toEqual([]);
  });
});

describe("passive-vague-agent (warning): by someone / by somebody / by people / by a man / by a woman after a passive", () => {
  const run = (t: string) => tags(checkPassiveVagueAgent(ctxOf(t)));
  it("warns for an agent that tells the reader nothing", () => {
    for (const t of ["The dog was found by someone at the market.", "The tower was built by a man.", "Rice is grown by people in Thailand.", "The bag was made by a woman.", "My bike was found by somebody."]) expect(run(t), t).toEqual(["passive-vague-agent:warning"]);
  });
  it("is quiet for a real agent, by + place / means, and the active", () => {
    for (const t of ["The bridge was built by a ruler.", "The cakes are made by Rose.", "The dog was found at the market.", "Someone found the dog.", "We went by bus.", "The bag was made by hand.", "A man built the tower.", "He sat by a man."]) expect(run(t), t).toEqual([]);
  });
});
