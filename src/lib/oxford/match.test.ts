import { describe, expect, it } from "vitest";
import { matchBankItem, buildOxfordIndex, compatiblePos } from "./match";
import type { OxfordRow } from "./parse-list";

const rows: OxfordRow[] = [
  { word: "a", variants: ["an"], pos: ["indefinite article"], level: "A1" },
  { word: "an", pos: ["indefinite article"], level: "A1" },
  { word: "answer", pos: ["noun", "verb"], level: "A1" },
  { word: "close", homograph: 1, pos: ["verb"], level: "A1" },
  { word: "close", homograph: 2, pos: ["adjective"], level: "A2" },
  { word: "close", homograph: 1, pos: ["noun"], level: "B2" },
  { word: "bank", note: "money", pos: ["noun"], level: "A1" },
  { word: "bank", note: "river", pos: ["noun"], level: "B1" },
  { word: "colour", pos: ["noun"], level: "A1" },
  { word: "apologize", pos: ["verb"], level: "A2" },
  { word: "programme", pos: ["noun"], level: "A1" },
  { word: "program", pos: ["noun"], level: "A2" },
  { word: "May", pos: ["noun"], level: "A1" },
  { word: "may", pos: ["modal verb"], level: "A2" },
  { word: "ice cream", pos: ["noun"], level: "A1" },
  { word: "check", pos: ["verb"], level: "A1" },
  { word: "fun", pos: ["noun"], level: "A1" },
  { word: "fun", pos: ["adjective"], level: "A2" },
  { word: "past", pos: ["adjective", "noun", "preposition"], level: "A2" },
];
const index = buildOxfordIndex(rows);
const item = (word: string, pos: string, forms?: Record<string, string>) => ({ id: `v-${word}`, word, pos, forms });

describe("compatiblePos", () => {
  it("maps the bank's part of speech to the Oxford ones it may match", () => {
    expect(compatiblePos("noun")).toEqual(["noun"]);
    expect(compatiblePos("determiner")).toEqual(["determiner", "indefinite article", "definite article"]);
    expect(compatiblePos("modal verb")).toEqual(["modal verb"]);
  });
});

describe("matchBankItem", () => {
  it("matches the same headword with a compatible part of speech", () => {
    expect(matchBankItem(item("answer", "verb"), index)).toMatchObject({ kind: "in-list", level: "A1" });
  });

  it("uses the level of the bank entry's part of speech when the headword sits at several levels", () => {
    expect(matchBankItem(item("close", "verb"), index)).toMatchObject({ kind: "in-list", level: "A1" });
    expect(matchBankItem(item("close", "adjective"), index)).toMatchObject({ kind: "in-list", level: "A2" });
    expect(matchBankItem(item("fun", "adjective"), index)).toMatchObject({ kind: "in-list", level: "A2" });
  });

  it("compares case-insensitively and lets the part of speech pick between May and may", () => {
    expect(matchBankItem(item("may", "modal verb"), index)).toMatchObject({ kind: "in-list", level: "A2" });
    expect(matchBankItem(item("May", "noun"), index)).toMatchObject({ kind: "in-list", level: "A1" });
  });

  it("matches a variant printed on the same line (a, an) and a determiner bank entry to an article", () => {
    expect(matchBankItem(item("an", "determiner"), index)).toMatchObject({ kind: "in-list", level: "A1" });
  });

  it("reports two senses of one part of speech at different levels as ambiguous, with the levels", () => {
    expect(matchBankItem(item("bank", "noun"), index)).toMatchObject({ kind: "ambiguous", levels: ["A1", "B1"] });
  });

  it("resolves an ambiguous sense with a chosen level", () => {
    expect(matchBankItem(item("bank", "noun"), index, { senseLevel: { "v-bank": "A1" } })).toMatchObject({ kind: "in-list", level: "A1" });
  });

  it("refuses a chosen level that is not one of the ambiguous ones", () => {
    expect(() => matchBankItem(item("bank", "noun"), index, { senseLevel: { "v-bank": "B2" } })).toThrow(/v-bank/);
  });

  it("matches a decided Oxford part of speech when Oxford labels the same word differently (other: determiner vs adj./pron.)", () => {
    expect(matchBankItem(item("past", "adverb"), index)).toMatchObject({ kind: "not-in-list", reason: "pos" });
    expect(matchBankItem(item("past", "adverb"), index, { otherPos: { "v-past": "preposition" } })).toMatchObject({ kind: "in-list", level: "A2" });
  });

  it("refuses a decided part of speech that the headword does not have", () => {
    expect(() => matchBankItem(item("past", "adverb"), index, { otherPos: { "v-past": "verb" } })).toThrow(/v-past/);
  });

  it("matches a decided base form for an inflected bank headword (these -> this, socks -> sock)", () => {
    expect(matchBankItem(item("answers", "noun"), index)).toEqual({ kind: "not-in-list", reason: "absent" });
    expect(matchBankItem(item("answers", "noun"), index, { lemma: { "v-answers": "answer" } })).toMatchObject({ kind: "in-list", level: "A1", spelling: "answer" });
  });

  it("matches across hyphens and spaces only when the exact form finds nothing (wifi -> Wi-Fi)", () => {
    const idx = buildOxfordIndex([{ word: "Wi-Fi", pos: ["noun"], level: "B1" }]);
    expect(matchBankItem(item("wifi", "noun"), idx)).toMatchObject({ kind: "in-list", level: "B1", spelling: "wi-fi" });
  });

  it("matches the other spelling: UK -ise bank word to Oxford -ize, and forms.usSpelling", () => {
    expect(matchBankItem(item("apologise", "verb"), index)).toMatchObject({ kind: "in-list", level: "A2", spelling: "apologize" });
    expect(matchBankItem(item("color", "noun", { ukSpelling: "colour" }), index)).toMatchObject({ kind: "in-list", level: "A1", spelling: "colour" });
  });

  it("prefers the exact spelling: programme and program are separate Oxford entries", () => {
    expect(matchBankItem(item("programme", "noun"), index)).toMatchObject({ kind: "in-list", level: "A1" });
    expect(matchBankItem(item("program", "noun"), index)).toMatchObject({ kind: "in-list", level: "A2" });
  });

  it("matches a multi-word bank entry only when Oxford lists it as a headword", () => {
    expect(matchBankItem(item("ice cream", "noun"), index)).toMatchObject({ kind: "in-list", level: "A1" });
    expect(matchBankItem(item("check in", "verb"), index)).toEqual({ kind: "not-in-list", reason: "phrase" });
  });

  it("says when the headword is in the list but not with the bank entry's part of speech", () => {
    expect(matchBankItem(item("check", "noun"), index)).toEqual({ kind: "not-in-list", reason: "pos", listed: [{ level: "A1", pos: ["verb"] }] });
  });

  it("says when the headword is not in the list at all", () => {
    expect(matchBankItem(item("zebra", "noun"), index)).toEqual({ kind: "not-in-list", reason: "absent" });
  });
});
