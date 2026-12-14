// The password rules of the account commands (docs/plans/login-plan.md C): at least 8 code points after NFKC, at most the
// core's cap (1024), no composition rules, not the login name, not one of the most common passwords. Messages are Thai
// with the English term and never repeat the password.
import { describe, expect, it } from "vitest";
import { MAX_PASSWORD_CODE_POINTS } from "./password";
import { COMMON_PASSWORDS, MIN_PASSWORD_CODE_POINTS, newPasswordProblem } from "./password-rules";

describe("newPasswordProblem", () => {
  it("accepts a household password with no composition rules (all lower case, Thai, spaces inside)", () => {
    expect(newPasswordProblem("correct horse", "Ploy")).toBeNull();
    expect(newPasswordProblem("แมวสีส้มกินปลา", "Ploy")).toBeNull();
    expect(newPasswordProblem("mangosteen", "Ploy")).toBeNull();
  });

  it("minimum is 8 code points after NFKC (Thai counts per code point)", () => {
    expect(MIN_PASSWORD_CODE_POINTS).toBe(8);
    expect(newPasswordProblem("abcdefg", "Ploy")).toMatch(/อย่างน้อย 8 ตัวอักษร/);
    expect(newPasswordProblem("abcdefg", "Ploy")).toMatch(/too short/);
    expect(newPasswordProblem("", "Ploy")).toMatch(/too short/);
    // 7 code points that NFKC turns into 8 (U+FB01 "ﬁ" -> "fi") are long enough
    expect(newPasswordProblem("ﬁabcde1", "Ploy")).toBeNull();
  });

  it("maximum is the core's cap (no second number to drift)", () => {
    expect(newPasswordProblem("a".repeat(MAX_PASSWORD_CODE_POINTS), "Ploy")).toBeNull();
    const msg = newPasswordProblem("a".repeat(MAX_PASSWORD_CODE_POINTS + 1), "Ploy");
    expect(msg).toMatch(/too long/);
    expect(msg).toContain(String(MAX_PASSWORD_CODE_POINTS));
  });

  it("white space only is refused", () => {
    expect(newPasswordProblem("         ", "Ploy")).toMatch(/ช่องว่าง/);
  });

  it("refuses the login name, compared as a login key (case, spaces, both sara am spellings)", () => {
    expect(newPasswordProblem("ploychan", "PloyChan")).toMatch(/ชื่อ/);
    expect(newPasswordProblem(" PLOY   CHAN ", "Ploy Chan")).toMatch(/login name/);
    expect(newPasswordProblem("น้ำฝนตกหนัก", "น้ําฝนตกหนัก")).toMatch(/login name/);
    expect(newPasswordProblem("ploychan1", "PloyChan")).toBeNull();
  });

  it("a password with characters a name may not have is still compared safely (no throw)", () => {
    expect(newPasswordProblem("abc​defgh", "Ploy")).toBeNull();
  });

  it("refuses the most common passwords, whatever the case", () => {
    for (const p of ["12345678", "password", "qwertyui", "PASSWORD", "Password1", "11111111"]) {
      expect(newPasswordProblem(p, "Ploy"), p).toMatch(/common/);
    }
    expect(COMMON_PASSWORDS.length).toBeGreaterThanOrEqual(20);
    for (const p of COMMON_PASSWORDS) expect([...p].length, p).toBeGreaterThanOrEqual(MIN_PASSWORD_CODE_POINTS);
  });

  it("no message repeats the password or the name", () => {
    const pw = "zzsecretzz";
    for (const [p, n] of [[pw.slice(0, 5), "Ploy"], [pw, pw], ["qwertyui", "Ploy"], ["x".repeat(2000), "Ploy"]] as const) {
      const msg = newPasswordProblem(p, n) ?? "";
      expect(msg).not.toBe("");
      expect(msg).not.toContain(p.slice(0, 5));
    }
  });
});
