// @vitest-environment node
import { describe, expect, it } from "vitest";
import { bonusTodo, type TodoEntry, type TodoSource } from "./bonus-todo";

const bank: TodoSource[] = [
  { id: "v-address", word: "address", pos: "noun", th: "ที่อยู่" },
  { id: "v-good", word: "good", pos: "adjective", th: "ดี", forms: { comparative: "better", superlative: "best" } },
  { id: "v-he", word: "he", pos: "pronoun", th: "เขา", forms: { object: "him / Him" } },
  { id: "v-ring", word: "ring", pos: "verb", th: "โทร" },
  { id: "v-ring-noun", word: "ring", pos: "noun", th: "แหวน" },
  { id: "v-big", word: "big", pos: "adjective", th: "ใหญ่", forms: { pattern: "be big", gradable: "yes" } },
];
const decks: TodoSource[] = [{ id: "v-afraid", word: "afraid", pos: "adjective", th: "กลัว" }];

const missing = {
  byLevel: {
    A1: [
      { word: "a", variants: ["an"], pos: ["indefinite article"] },
      { word: "above", pos: ["preposition", "adverb"] },
      { word: "afraid", pos: ["adjective"] }, // already in a deck
      { word: "best", pos: ["adjective", "adverb"] }, // a listed form of good (A)
      { word: "him", pos: ["pronoun"] }, // a listed form of he (A), "/" lists split, any case
    ],
    A2: [{ word: "ring", pos: ["adjective"] }],
    B1: [{ word: "yes", pos: ["exclamation"] }], // "gradable: yes" is a marker, not a form
    B2: [
      { word: "Address", pos: ["verb"] }, // same headword as the taught noun (B)
      { word: "above", pos: ["adjective"] }, // same headword as an earlier row of the list
    ],
  },
};

describe("bonusTodo (the work list for the bonus decks)", () => {
  const out = bonusTodo(missing, bank, decks);
  const words = (rows: TodoEntry[]) => rows.map((r) => `${r.word}/${r.pos}`);

  it("drops the rows that are a listed form of a bank word (A) and the rows already in a deck", () => {
    expect(words(out.todo.A1)).toEqual(["a/indefinite article", "above/preposition"]);
    expect(out.coveredByForm.map((r) => `${r.word}=${r.formOf}`)).toEqual(["best=v-good", "him=v-he"]);
    expect(out.inDecks.map((r) => `${r.word}=${r.id}`)).toEqual(["afraid=v-afraid"]);
  });

  it("a row with several parts of speech is ONE entry: pos is the first listed, the others are listed for the writer", () => {
    expect(out.todo.A1[1]).toEqual({ word: "above", pos: "preposition", otherPos: ["adverb"], level: "A1", id: "v-above" });
    expect(out.todo.A1[0]).toEqual({ word: "a", pos: "indefinite article", variants: ["an"], level: "A1", id: "v-a" });
  });

  it("flags a headword the bank already teaches (B): sameHeadwordAs, the taught gloss, and an id v-<word>-<pos>", () => {
    expect(out.todo.B2[0]).toEqual({ word: "Address", pos: "verb", level: "B2", id: "v-address-verb", sameHeadwordAs: "v-address", taughtTh: { "v-address": "ที่อยู่" } });
    expect(out.todo.A2[0]).toMatchObject({ id: "v-ring-adjective", sameHeadwordAs: "v-ring, v-ring-noun" });
  });

  it("a headword met earlier in the work list or a deck gets the v-<word>-<pos> id too (no id clash between two new entries)", () => {
    expect(out.todo.B2[1]).toEqual({ word: "above", pos: "adjective", level: "B2", id: "v-above-adjective", sameHeadwordInDecks: "v-above" });
  });

  it("a form equal to its own entry's headword (run: past participle run) is not A: the row is another part of speech (B)", () => {
    const run = [{ id: "v-run", word: "run", pos: "verb", th: "วิ่ง", forms: { past: "ran", pastParticiple: "run" } }];
    const r = bonusTodo({ byLevel: { B1: [{ word: "run", pos: ["noun"] }] } }, run, []);
    expect(r.coveredByForm).toEqual([]);
    expect(r.todo.B1).toEqual([{ word: "run", pos: "noun", level: "B1", id: "v-run-noun", sameHeadwordAs: "v-run", taughtTh: { "v-run": "วิ่ง" } }]);
  });

  it("a second sense with the SAME part of speech as a taught word (bank: river) cannot be a bonus entry: listed apart, for the owner", () => {
    const b = [{ id: "v-bank", word: "bank", pos: "noun", th: "ธนาคาร" }];
    const r = bonusTodo({ byLevel: { B1: [{ word: "bank", note: "river", pos: ["noun"] }] } }, b, []);
    expect(r.todo.B1).toEqual([]);
    expect(r.sameHeadwordAndPos).toEqual([{ word: "bank", pos: "noun", level: "B1", note: "river", taught: "v-bank" }]);
    expect(r.counts.B1).toMatchObject({ rows: 1, todo: 0, sameHeadwordAndPos: 1 });
  });

  it("a row that repeats a variant of an earlier row with the same part of speech (a, an / an) is written once", () => {
    const r = bonusTodo({ byLevel: { A1: [{ word: "a", variants: ["an"], pos: ["indefinite article"] }, { word: "an", pos: ["indefinite article"] }] } }, [], []);
    expect(r.todo.A1.map((t) => t.id)).toEqual(["v-a"]);
    expect(r.duplicates).toEqual([{ word: "an", level: "A1", of: "v-a" }]);
  });

  it("the same holds once the first row is written: a deck entry `a` also covers the later row `an`", () => {
    const deck = [{ id: "v-a", word: "a", pos: "indefinite article" }] as unknown as Parameters<typeof bonusTodo>[2];
    const r = bonusTodo({ byLevel: { A1: [{ word: "a", variants: ["an"], pos: ["indefinite article"] }, { word: "an", pos: ["indefinite article"] }] } }, [], deck);
    expect(r.todo.A1).toEqual([]);
    expect(r.duplicates).toEqual([{ word: "an", level: "A1", of: "v-a" }]);
  });

  it("two homographs (tear¹ verb, noun / tear² noun) are two entries: tear¹ takes its first pos, tear² the noun", () => {
    const r = bonusTodo({ byLevel: { B2: [{ word: "tear", pos: ["verb", "noun"] }, { word: "tear", pos: ["noun"] }] } }, [], []);
    expect(r.todo.B2.map((t) => `${t.id}/${t.pos}`)).toEqual(["v-tear/verb", "v-tear-noun/noun"]);
    expect(r.duplicates).toEqual([]);
  });

  it("keeps Oxford's note on the sense", () => {
    const r = bonusTodo({ byLevel: { B2: [{ word: "fair", note: "event", pos: ["noun"] }] } }, [], []);
    expect(r.todo.B2[0]).toMatchObject({ word: "fair", note: "event" });
  });

  it("markers of forms (pattern, gradable) are not forms", () => {
    expect(words(out.todo.B1)).toEqual(["yes/exclamation"]);
  });

  it("counts per level", () => {
    expect(out.counts).toEqual({
      A1: { rows: 5, coveredByForm: 2, inDecks: 1, sameHeadwordAndPos: 0, duplicates: 0, todo: 2, sameHeadword: 0 },
      A2: { rows: 1, coveredByForm: 0, inDecks: 0, sameHeadwordAndPos: 0, duplicates: 0, todo: 1, sameHeadword: 1 },
      B1: { rows: 1, coveredByForm: 0, inDecks: 0, sameHeadwordAndPos: 0, duplicates: 0, todo: 1, sameHeadword: 0 },
      B2: { rows: 2, coveredByForm: 0, inDecks: 0, sameHeadwordAndPos: 0, duplicates: 0, todo: 2, sameHeadword: 1 },
    });
  });
});
