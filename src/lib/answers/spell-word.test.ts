import { describe, expect, it } from "vitest";
import { acceptedSpellings, isSpelledRight, spellDiff, spellingHint } from "./spell-word";

const colourEntry = { word: "colour", forms: { plural: "colours", usSpelling: "color" } };
const colour = acceptedSpellings(colourEntry);
const friend = acceptedSpellings({ word: "friend", forms: { plural: "friends" } });

describe("acceptedSpellings / isSpelledRight (spell_word is graded with the existing normaliser)", () => {
  it("the headword, whatever the case and the spaces around it", () => {
    for (const typed of ["friend", "Friend", "  FRIEND ", "friend."]) expect(isSpelledRight(typed, friend), typed).toBe(true);
  });
  it("a word with two valid spellings accepts both: from the entry's forms and from the UK/US table", () => {
    expect(colour).toEqual(["colour", "color"]);
    expect(friend).toEqual(["friend"]);
    expect(isSpelledRight("color", colour)).toBe(true);
    expect(isSpelledRight("colour", colour)).toBe(true);
    // not in the entry's forms, but in spelling.ts
    expect(isSpelledRight("favorite", acceptedSpellings({ word: "favourite" }))).toBe(true);
    expect(isSpelledRight("favourite", acceptedSpellings({ word: "favorite" }))).toBe(true);
  });
  it("another form of the word is NOT its spelling (the plural, the past form)", () => {
    expect(isSpelledRight("friends", friend)).toBe(false);
    expect(isSpelledRight("colours", colour)).toBe(false);
  });
  it("wrong letters and an empty answer are wrong", () => {
    for (const typed of ["freind", "frend", "friendd", "", "   "]) expect(isSpelledRight(typed, friend), typed).toBe(false);
  });
  it("a two-word entry needs both words", () => {
    const iceCream = acceptedSpellings({ word: "ice cream" });
    expect(isSpelledRight("ice cream", iceCream)).toBe(true);
    expect(isSpelledRight("  Ice   cream ", iceCream)).toBe(true); // spaces are normalised
    expect(isSpelledRight("icecream", iceCream)).toBe(false);
    expect(isSpelledRight("ice", iceCream)).toBe(false);
  });
});

describe("spellDiff (where the typed word differs from the right spelling)", () => {
  const marks = (d: ReturnType<typeof spellDiff>) => ({ target: d.target.map((c) => (c.ok ? c.ch : `[${c.ch}]`)).join(""), typed: d.typed.map((c) => (c.ok ? c.ch : `[${c.ch}]`)).join("") });
  it("two letters swapped", () => {
    // one letter out of place: the same letter is marked once on each side, everything else matches
    const d = spellDiff("freind", friend);
    const off = (cs: typeof d.target) => cs.filter((c) => !c.ok).map((c) => c.ch);
    expect(off(d.target)).toHaveLength(1);
    expect(off(d.typed)).toEqual(off(d.target));
    expect(["i", "e"]).toContain(off(d.target)[0]);
  });
  it("a missing letter is marked in the right spelling; nothing is marked in what was typed", () => {
    expect(marks(spellDiff("frend", friend))).toEqual({ target: "fr[i]end", typed: "frend" });
  });
  it("an extra letter is marked in what was typed", () => {
    expect(marks(spellDiff("friendd", friend))).toEqual({ target: "friend", typed: "friend[d]" });
  });
  it("a wrong letter is marked on both sides", () => {
    expect(marks(spellDiff("frient", friend))).toEqual({ target: "frien[d]", typed: "frien[t]" });
  });
  it("compares with the accepted spelling that is closest to what was typed (colr -> color, colur -> colour)", () => {
    expect(spellDiff("colr", colour).target.map((c) => c.ch).join("")).toBe("color");
    expect(spellDiff("colur", colour).target.map((c) => c.ch).join("")).toBe("colour");
  });
  it("ignores case and outer spaces; reports the positions (1-based) of the letters to fix in the right spelling", () => {
    const d = spellDiff("  FREND ", friend);
    expect(d.target.filter((c) => !c.ok).map((c) => c.ch)).toEqual(["i"]);
    expect(d.fix).toEqual([3]);
  });
});

describe("no spellings at all (the entry is missing)", () => {
  it("nothing is right", () => {
    expect(isSpelledRight("friend", [])).toBe(false);
  });
});

describe("spellingHint (a device with no English voice)", () => {
  it("the first letter and one blank per remaining letter, spaces kept", () => {
    expect(spellingHint("friend")).toEqual({ pattern: "f _ _ _ _ _", letters: 6 });
    expect(spellingHint("ice cream")).toEqual({ pattern: "i _ _   _ _ _ _ _", letters: 8 });
  });
});
