// The rules for a NEW password, used by the account commands (docs/plans/login-plan.md C). A household app: a length
// floor, no composition rules, not the login name, not one of the most common passwords. The ceiling is the core's own cap
// (password.ts), so there is one number. Messages are Thai with the English term and never repeat the password.
import { loginKey } from "./name";
import { MAX_PASSWORD_CODE_POINTS, normalizePassword } from "./password";

export const MIN_PASSWORD_CODE_POINTS = 8;

/** Lower case, compared after NFKC + lower case. Only entries of at least 8 code points (shorter ones fail the length rule). */
export const COMMON_PASSWORDS: readonly string[] = [
  "12345678", "123456789", "1234567890", "87654321", "11111111", "00000000", "88888888", "99999999", "12341234",
  "11223344", "12121212", "password", "password1", "password12", "password123", "passw0rd", "qwertyui", "qwertyuiop",
  "qwerty123", "asdfghjk", "asdfghjkl", "zxcvbnm1", "1q2w3e4r", "1qaz2wsx", "abcd1234", "abcdefgh", "iloveyou",
  "sunshine", "princess", "football", "baseball", "superman", "trustno1", "welcome1", "letmein1", "11112222",
];

const COMMON = new Set(COMMON_PASSWORDS);

/** Same comparison as a login name, without refusing what a name may not contain (a password may contain anything). */
function asKey(s: string): string {
  try {
    return loginKey(s);
  } catch {
    return s.normalize("NFKC").toLowerCase().normalize("NFKC").trim().replace(/\s+/gu, " ");
  }
}

/** Why this new password is refused (one Thai + English sentence), or null when it is fine. */
export function newPasswordProblem(password: string, loginName: string): string | null {
  // the cheap check first: no NFKC over a huge paste
  if (password.length > 4 * MAX_PASSWORD_CODE_POINTS) return tooLong();
  const length = [...normalizePassword(password)].length;
  if (length > MAX_PASSWORD_CODE_POINTS) return tooLong();
  if (length < MIN_PASSWORD_CODE_POINTS) return `รหัสผ่านสั้นเกินไป ต้องมีอย่างน้อย ${MIN_PASSWORD_CODE_POINTS} ตัวอักษร (password too short)`;
  if (password.trim() === "") return "รหัสผ่านเป็นช่องว่างล้วนไม่ได้ (password cannot be only spaces)";
  if (asKey(password) === asKey(loginName)) return "รหัสผ่านต้องไม่เหมือนชื่อที่ใช้เข้าสู่ระบบ (password must not be the login name)";
  if (COMMON.has(normalizePassword(password).toLowerCase())) return "รหัสผ่านนี้คนใช้กันมาก เดาง่าย เลือกอันอื่น (password too common)";
  return null;
}

function tooLong(): string {
  return `รหัสผ่านยาวเกิน ${MAX_PASSWORD_CODE_POINTS} ตัวอักษร (password too long)`;
}
