// Login names (docs/plans/login-plan.md B). One function for what is shown and one for what is compared; the account
// commands and the login route both use these, so a name typed either way finds the same learner. Both refuse the same
// characters, so they always agree on which names exist.
import { InvalidNameError } from "./errors";

export const NAME_MAX_CODE_POINTS = 40;

// Control (Cc), format (Cf) and default-ignorable code points (variation selectors, hangul fillers U+115F/U+1160/U+3164/
// U+FFA0, zero-width joiners ...) render as nothing, so two names that look the same could get different keys.
// U+2800 (braille blank) is not default-ignorable but renders blank too.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}⠀]/u;

const collapse = (s: string) => s.trim().replace(/\s+/gu, " ");

function refuseInvisible(...forms: string[]): void {
  // white space (tab, newline, ideographic space ...) is not refused: it is collapsed to one space
  if (forms.some((f) => INVISIBLE.test(f.replace(/\s/gu, "")))) throw new InvalidNameError("ชื่อมีอักขระควบคุมหรืออักขระที่มองไม่เห็น");
  // U+FFFD = bytes that could not be decoded (a terminal in the wrong encoding): the name would not be what was typed
  if (forms.some((f) => f.includes("\uFFFD"))) throw new InvalidNameError("ชื่อมีตัวอักษรที่อ่านไม่ออก (U+FFFD) พิมพ์ใหม่");
}

/**
 * The name compared at sign-in: NFKC -> lower case -> NFKC again (close to NFKC_Casefold; JavaScript has no case fold),
 * then trimmed with runs of white space made one space. NFKC (not NFC) because sara am U+0E33 decomposes to
 * U+0E4D U+0E32, so both ways of typing it give one key. Throws InvalidNameError for the characters displayName refuses.
 */
export function loginKey(raw: string): string {
  const key = collapse(raw.normalize("NFKC").toLowerCase().normalize("NFKC"));
  refuseInvisible(raw, key);
  return key;
}

/** The name shown: NFC, trimmed, one space between words, 1..40 code points, no control or invisible characters. */
export function displayName(raw: string): string {
  const name = collapse(raw.normalize("NFC"));
  if (name === "") throw new InvalidNameError("ชื่อว่างไม่ได้");
  refuseInvisible(raw, name, raw.normalize("NFKC"));
  if ([...name].length > NAME_MAX_CODE_POINTS) throw new InvalidNameError(`ชื่อยาวได้ไม่เกิน ${NAME_MAX_CODE_POINTS} ตัวอักษร`);
  return name;
}
