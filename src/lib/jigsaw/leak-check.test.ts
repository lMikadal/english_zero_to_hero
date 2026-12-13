import { describe, expect, it } from "vitest";
import { carriesSecret } from "./leak-check";

describe("carriesSecret", () => {
  it("a Latin word: whole words in any case, in text, JSON and attribute values", () => {
    expect(carriesSecret('{"word":"car"}', "car")).toBe(true);
    expect(carriesSecret("<p>Car</p>", "car")).toBe(true);
    expect(carriesSecret('aria-label="the car"', "car")).toBe(true);
    expect(carriesSecret("ice cream", "ice cream")).toBe(true);
  });

  it("a Latin word inside a longer word or a token is not that word", () => {
    expect(carriesSecret('"fill":"card"', "car")).toBe(false);
    expect(carriesSecret("scarf", "car")).toBe(false);
    expect(carriesSecret("cats", "cat")).toBe(false);
  });

  it("Thai and paths are plain substrings (no word boundaries in Thai)", () => {
    expect(carriesSecret("<b>รถยนต์</b>", "รถยนต์")).toBe(true);
    expect(carriesSecret("ทายถูก: แมวน้อย", "แมว")).toBe(true);
    expect(carriesSecret('d="M 0 262 L 300 262"', "M 0 262 L 300 262")).toBe(true);
    expect(carriesSecret('d="M0,262L300,262"', "M 0 262 L 300 262")).toBe(false);
  });
});
