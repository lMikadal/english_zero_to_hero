// Login names (docs/plans/login-plan.md B). One function for what is shown and one for what is compared; the account
// commands and the login route both use these, so a name typed either way finds the same learner.
import { InvalidNameError } from "./errors";

export const NAME_MAX_CODE_POINTS = 40;

const collapse = (s: string) => s.trim().replace(/\s+/gu, " ");

/**
 * The name compared at sign-in: NFKC -> lower case -> NFKC again (close to NFKC_Casefold; JavaScript has no case fold),
 * then trimmed with runs of white space made one space. NFKC (not NFC) because sara am U+0E33 decomposes to
 * U+0E4D U+0E32, so both ways of typing it give one key.
 */
export function loginKey(raw: string): string {
  return collapse(raw.normalize("NFKC").toLowerCase().normalize("NFKC"));
}

/** The name shown: NFC, trimmed, one space between words, 1..40 code points, no control or invisible format characters. */
export function displayName(raw: string): string {
  const name = collapse(raw.normalize("NFC"));
  if (name === "") throw new InvalidNameError("ชื่อว่างไม่ได้");
  if (/[\p{Cc}\p{Cf}]/u.test(name)) throw new InvalidNameError("ชื่อมีอักขระควบคุมหรืออักขระที่มองไม่เห็น");
  if ([...name].length > NAME_MAX_CODE_POINTS) throw new InvalidNameError(`ชื่อยาวได้ไม่เกิน ${NAME_MAX_CODE_POINTS} ตัวอักษร`);
  return name;
}
