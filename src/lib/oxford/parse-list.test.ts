import { describe, expect, it } from "vitest";
import { parseOxfordList } from "./parse-list";

// Short synthetic samples in the shape of `pdftotext` (reading order) output of the Oxford 3000 by CEFR level PDF.
// Made-up words where the shape is all that matters; the real file is never committed.
const sample = (...lines: string[]) => lines.join("\n");

describe("parseOxfordList", () => {
  it("ignores everything before the first level header and reads one row per line", () => {
    const rows = parseOxfordList(sample("The Oxford 3000™ by CEFR level", "Some intro sentence, from A1 to B2 level.", "", "A1", "apple n.", "run v.", "A2", "zebra n."));
    expect(rows).toEqual([
      { word: "apple", pos: ["noun"], level: "A1" },
      { word: "run", pos: ["verb"], level: "A1" },
      { word: "zebra", pos: ["noun"], level: "A2" },
    ]);
  });

  it("skips page furniture: copyright, page numbers, repeated title, blank lines", () => {
    const rows = parseOxfordList(sample("A1", "apple n.", "", "© Oxford University Press", "", "1 / 12", "", "The Oxford 3000™ by CEFR level", "", "bread n."));
    expect(rows.map((r) => r.word)).toEqual(["apple", "bread"]);
  });

  it("drops the control characters pdftotext leaves in (form feed at a page break, a stray backspace)", () => {
    const rows = parseOxfordList(sample("A1", "apple n.", "© Oxford University Press\b", "\fbread n."));
    expect(rows.map((r) => r.word)).toEqual(["apple", "bread"]);
  });

  it("writes a curly apostrophe as a straight one and drops the trademark sign", () => {
    const rows = parseOxfordList(sample("A1", "o’clock adv.", "B1", "Wi-Fi™ n."));
    expect(rows.map((r) => r.word)).toEqual(["o'clock", "Wi-Fi"]);
  });

  it("reads every part of speech of a line, split by comma and slash, as full names", () => {
    const rows = parseOxfordList(sample("A1", "each det./pron./adv.", "few det./adj., pron.", "OK exclam., adj./adv."));
    expect(rows[0].pos).toEqual(["determiner", "pronoun", "adverb"]);
    expect(rows[1].pos).toEqual(["determiner", "adjective", "pronoun"]);
    expect(rows[2]).toEqual({ word: "OK", pos: ["exclamation", "adjective", "adverb"], level: "A1" });
  });

  it('reads the one spelled-out "noun." of the real list like "n."', () => {
    expect(parseOxfordList(sample("A2", "per cent noun., adj./adv."))).toEqual([{ word: "per cent", pos: ["noun", "adjective", "adverb"], level: "A2" }]);
  });

  it("knows the multi-word parts of speech", () => {
    const rows = parseOxfordList(sample("A1", "can1 modal v.", "be v., auxiliary v.", "the definite article", "to prep., infinitive marker", "one number/det., pron."));
    expect(rows.map((r) => r.pos)).toEqual([
      ["modal verb"],
      ["verb", "auxiliary verb"],
      ["definite article"],
      ["preposition", "infinitive marker"],
      ["number", "determiner", "pronoun"],
    ]);
  });

  it("keeps multi-word headwords whole", () => {
    const rows = parseOxfordList(sample("A1", "because of prep.", "all right adj./adv., exclam.", "any more adv."));
    expect(rows.map((r) => r.word)).toEqual(["because of", "all right", "any more"]);
    expect(rows[0].pos).toEqual(["preposition"]);
  });

  it("does not take a headword that is itself a part-of-speech word as the part of speech", () => {
    const rows = parseOxfordList(sample("A1", "number n.", "four number"));
    expect(rows).toEqual([
      { word: "number", pos: ["noun"], level: "A1" },
      { word: "four", pos: ["number"], level: "A1" },
    ]);
  });

  it('splits "a, an" into the headword and its variant', () => {
    const rows = parseOxfordList(sample("A1", "a, an indefinite article", "an indefinite article"));
    expect(rows[0]).toEqual({ word: "a", variants: ["an"], pos: ["indefinite article"], level: "A1" });
    expect(rows[1]).toEqual({ word: "an", pos: ["indefinite article"], level: "A1" });
  });

  it("reads the homograph number off the headword", () => {
    const rows = parseOxfordList(sample("A1", "close1 v.", "A2", "close2 adj."));
    expect(rows).toEqual([
      { word: "close", homograph: 1, pos: ["verb"], level: "A1" },
      { word: "close", homograph: 2, pos: ["adjective"], level: "A2" },
    ]);
  });

  it("keeps a bracketed sense note apart from the headword", () => {
    const rows = parseOxfordList(sample("A1", "bank (money) n.", "last1 (final) det.", "B1", "bank (river) n."));
    expect(rows).toEqual([
      { word: "bank", note: "money", pos: ["noun"], level: "A1" },
      { word: "last", homograph: 1, note: "final", pos: ["determiner"], level: "A1" },
      { word: "bank", note: "river", pos: ["noun"], level: "B1" },
    ]);
  });

  it("joins a part-of-speech list that wraps onto the next line (line ends in a comma or slash), across page furniture", () => {
    const rows = parseOxfordList(sample("A1", "light (from the sun/a lamp) n.,", "adj.", "second1 (next after the first) det./", "", "© Oxford University Press", "", "number", "sea n."));
    expect(rows).toEqual([
      { word: "light", note: "from the sun/a lamp", pos: ["noun", "adjective"], level: "A1" },
      { word: "second", homograph: 1, note: "next after the first", pos: ["determiner", "number"], level: "A1" },
      { word: "sea", pos: ["noun"], level: "A1" },
    ]);
  });

  it("keeps British spellings as written (no folding in the parser)", () => {
    const rows = parseOxfordList(sample("A1", "colour n.", "organize v.", "analyse v."));
    expect(rows.map((r) => r.word)).toEqual(["colour", "organize", "analyse"]);
  });

  it("lists the same headword once per level when its parts of speech sit at different levels", () => {
    const rows = parseOxfordList(sample("A1", "like (find sb/sth pleasant) v.", "B1", "like (find sb/sth pleasant) n."));
    expect(rows.map((r) => [r.word, r.level, r.pos.join()])).toEqual([["like", "A1", "verb"], ["like", "B1", "noun"]]);
  });

  it("throws on a line it cannot read, naming the line", () => {
    expect(() => parseOxfordList(sample("A1", "apple n.", "strange line without pos"))).toThrow(/line 3: "strange line without pos"/);
  });

  it("throws when a part-of-speech list is still open at the end", () => {
    expect(() => parseOxfordList(sample("A1", "light n.,"))).toThrow(/light n\.,/);
  });
});
