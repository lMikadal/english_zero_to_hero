// Login names (docs/plans/login-plan.md B): what is shown (displayName) and what is compared (loginKey).
import { describe, expect, it } from "vitest";
import { InvalidNameError } from "./errors";
import { displayName, loginKey, NAME_MAX_CODE_POINTS } from "./name";

const SARA_AM = "ำ"; // ำ typed as one character
const NIKHAHIT_SARA_AA = "ํา"; // ํ + า, the same vowel typed as two

describe("loginKey", () => {
  it("both spellings of sara am give the same key (NFKC splits U+0E33; NFC would not)", () => {
    expect(loginKey(`น${SARA_AM}ฝน`)).toBe(loginKey(`น${NIKHAHIT_SARA_AA}ฝน`));
    expect(`น${SARA_AM}ฝน`.normalize("NFC")).not.toBe(`น${NIKHAHIT_SARA_AA}ฝน`.normalize("NFC"));
  });
  it("ignores upper/lower case", () => {
    expect(loginKey("Ploy")).toBe(loginKey("pLOY"));
    expect(loginKey("Ploy")).toBe("ploy");
  });
  it("trims and collapses any run of white space to one space", () => {
    expect(loginKey("  Mali \t  Chan\n")).toBe("mali chan");
    expect(loginKey("mali　chan")).toBe("mali chan"); // ideographic space: NFKC makes it a plain space
  });
  it("folds compatibility forms (full-width letters and digits)", () => {
    expect(loginKey("ＰＬＯＹ１")).toBe("ploy1");
  });
  it("is stable: the key of a key is itself", () => {
    for (const n of ["Ploy", `น${SARA_AM}ฝน`, "  A  b "]) expect(loginKey(loginKey(n))).toBe(loginKey(n));
  });
});

describe("displayName", () => {
  it("NFC, trimmed, inner white space collapsed; case is kept", () => {
    expect(displayName("  Ploy   Chan ")).toBe("Ploy Chan");
    expect(displayName("é")).toBe("é");
  });
  it(`accepts 1..${NAME_MAX_CODE_POINTS} code points (Thai combining marks count as code points)`, () => {
    expect(NAME_MAX_CODE_POINTS).toBe(40);
    expect(displayName("ก".repeat(40))).toHaveLength(40);
    expect(() => displayName("ก".repeat(41))).toThrow(InvalidNameError);
    expect(displayName("😀".repeat(40))).toBe("😀".repeat(40)); // 40 code points, 80 UTF-16 units
  });
  it.each([[""], ["   "], ["\t\n"]])("refuses an empty name %j", (raw) => {
    expect(() => displayName(raw)).toThrow(InvalidNameError);
  });
  it.each([["a\u0000b"], ["a\u0007b"], ["a\u007Fb"], ["a​b"], ["a‮b"]])("refuses control and invisible format characters %j", (raw) => {
    expect(() => displayName(raw)).toThrow(InvalidNameError);
  });
  it.each([
    ["variation selector", "a️b"],
    ["variation selector supplement", "a\u{E0100}b"],
    ["hangul filler U+3164", "aㅤb"],
    ["halfwidth hangul filler U+FFA0", "aﾠb"],
    ["hangul choseong filler U+115F", "aᅟb"],
    ["hangul jungseong filler U+1160", "aᅠb"],
    ["braille blank U+2800", "a⠀b"],
    ["zero-width joiner", "a‍b"],
    ["combining grapheme joiner", "a͏b"],
    ["only a filler", "ㅤ"],
  ])("refuses invisible (default-ignorable) characters: %s, in displayName AND loginKey", (_, raw) => {
    expect(() => displayName(raw)).toThrow(InvalidNameError);
    expect(() => loginKey(raw)).toThrow(InvalidNameError);
  });
  it("refuses U+FFFD (a byte sequence the terminal could not decode) in displayName AND loginKey", () => {
    for (const raw of ["Pl\uFFFDoy", "\uFFFD"]) {
      expect(() => displayName(raw)).toThrow(InvalidNameError);
      expect(() => loginKey(raw)).toThrow(InvalidNameError);
    }
    expect(() => displayName("Pl\uFFFDoy")).toThrow(/อ่านไม่ออก/);
  });
  it("loginKey refuses the same control characters as displayName, so the two always agree", () => {
    for (const raw of ["a\u0000b", "a\u007Fb", "a​b", "a‮b"]) expect(() => loginKey(raw), JSON.stringify(raw)).toThrow(InvalidNameError);
    expect(loginKey("Ploy นำฝน")).toBe("ploy นําฝน");
  });
  it("the error says what is wrong in Thai and never repeats the name", () => {
    try {
      displayName("secret\u0000name");
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toMatch(/[ก-๙]/);
      expect((e as Error).message).not.toContain("secret");
    }
  });
});
