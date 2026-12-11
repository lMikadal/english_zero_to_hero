import { describe, expect, it } from "vitest";
import { isRightGuess, normalizeGuess } from "./guess";

describe("normalizeGuess", () => {
  it.each([
    ["cat", "cat"],
    ["  Cat  ", "cat"],
    ["CAT", "cat"],
    ["cat.", "cat"],
    ["cat .", "cat"],
    ["ice   cream", "ice cream"],
    ["Ice\tCream.", "ice cream"],
    ["ｃａｔ", "cat"], // fullwidth letters (some phone keyboards)
    ["c​at", "cat"], // a zero-width space pasted in
    ["c\u00adat", "cat"], // a soft hyphen
    ["c\u2060at", "cat"], // a word joiner
    ["ice-cream", "ice cream"], // a hyphen is a space
    ["T - shirt", "t shirt"],
    ["", ""],
    [" . ", ""],
  ])("%j -> %j", (raw, want) => {
    expect(normalizeGuess(raw)).toBe(want);
  });
  it("drops only one trailing full stop, and no other punctuation", () => {
    expect(normalizeGuess("cat..")).toBe("cat.");
    expect(normalizeGuess("cat!")).toBe("cat!");
    expect(normalizeGuess(".cat")).toBe(".cat");
  });
});

describe("isRightGuess", () => {
  it("matches the word, case and spaces ignored", () => {
    expect(isRightGuess(" Cat. ", "cat")).toBe(true);
    expect(isRightGuess("cats", "cat")).toBe(false);
    expect(isRightGuess("dog", "cat")).toBe(false);
  });
  it("matches any of the accepted spellings", () => {
    expect(isRightGuess("Cats", "cat", ["cats"])).toBe(true);
    expect(isRightGuess("colour", "color", ["colour"])).toBe(true);
  });
  it("an empty guess is never right, even against an empty word", () => {
    expect(isRightGuess("  ", "cat")).toBe(false);
    expect(isRightGuess("", "")).toBe(false);
  });
  it("a hyphen and a space are the same, on both sides; nothing else is folded", () => {
    expect(isRightGuess("ice-cream", "ice cream")).toBe(true);
    expect(isRightGuess("ice cream", "ice-cream")).toBe(true);
    expect(isRightGuess("T-shirt", "t-shirt")).toBe(true);
    expect(isRightGuess("t shirt", "t-shirt")).toBe(true);
    expect(isRightGuess("tshirt", "t-shirt")).toBe(false);
    expect(isRightGuess("tshirt", "t-shirt", ["tshirt"])).toBe(true);
    expect(isRightGuess("icecream", "ice cream")).toBe(false);
  });
  it("does not fold one letter away (spelling counts)", () => {
    expect(isRightGuess("ct", "cat")).toBe(false);
    expect(isRightGuess("catt", "cat")).toBe(false);
  });
});
