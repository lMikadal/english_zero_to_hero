// @vitest-environment node
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readContent } from "./loader";
import { posLabelTh } from "./pos-label";

describe("posLabelTh (the part of speech in Thai, shown when a headword has two entries)", () => {
  it("names the common parts of speech", () => {
    expect(posLabelTh("noun")).toBe("คำนาม");
    expect(posLabelTh("verb")).toBe("คำกริยา");
    expect(posLabelTh("adjective")).toBe("คำคุณศัพท์");
    expect(posLabelTh("Modal Verb")).toBe("กริยาช่วย");
  });
  it("has a Thai label for every part of speech in the bank and the bonus decks", () => {
    const real = readContent(path.resolve(import.meta.dirname, "../../../content"));
    const missing = [...new Set(real.vocab.flatMap((f) => f.items).map((v) => v.pos))].filter((p) => !/[฀-๿]/.test(posLabelTh(p)));
    expect(missing).toEqual([]);
  });
  it("has a Thai label for every part of speech the Oxford 3000 list uses", () => {
    const oxford = ["noun", "verb", "adjective", "adverb", "preposition", "pronoun", "conjunction", "determiner", "exclamation", "number", "modal verb", "auxiliary verb", "indefinite article", "definite article", "infinitive marker"];
    expect(oxford.filter((p) => !/[\u0E00-\u0E7F]/.test(posLabelTh(p)))).toEqual([]);
  });
  it("an unknown part of speech is shown as it is", () => {
    expect(posLabelTh("particle")).toBe("particle");
  });
});
