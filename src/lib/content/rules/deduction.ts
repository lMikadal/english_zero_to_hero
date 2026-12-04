// Shared readers for week 38 (modals-deduction, day 260): might / may for possibility and must be / can't be for a present deduction.
// Pure functions of one sentence; used by the grammar gate (grammar-not-yet), modal-base and the deduction-form / maybe-form rules.
import { PROPER_NAMES } from "./allowlists";

const NAMES = PROPER_NAMES.map((n) => n.toLowerCase());
/**
 * The states a deduction is about (He must be tired, It can't be true, They must be at home). Closed on purpose: the rules with must that
 * phase 2 taught use behaviour words (You must be careful / quiet / safe / ready / on time / late), which are NOT here, so they stay free.
 */
export const DEDUCTION_STATES: readonly string[] = [
  "tired", "hungry", "thirsty", "ill", "sick", "asleep", "awake", "angry", "sad", "happy", "worried", "lonely", "rich", "poor", "busy", "broken", "lost",
  "wrong", "right", "true", "wet", "cold", "hot", "expensive", "cheap", "new", "old", "empty", "full", "real", "bored", "excited", "scared", "afraid",
  "frightened", "surprised", "upset", "nervous", "home", "out", "away", "delicious", "heavy", "dangerous", "difficult", "easy", "fun", "boring", "missing",
];
const DETERMINERS = ["a", "an", "the", "my", "your", "his", "her", "our", "their", "its"];
const STATE = `(?:(?:very|so|really|quite)\\s+)?(?:${DEDUCTION_STATES.join("|")})\\b`;
/** What follows "be" in a deduction: a state, a noun phrase, a name (Leo, Leo's mother), or a place of being (at home / work / school, in bed). */
export const DEDUCTION_COMPLEMENT = `(?:${STATE}|(?:${DETERMINERS.join("|")})\\s+[a-z]|(?:${NAMES.join("|")})(?:'s)?\\b|at\\s+(?:home|work|school)\\b|in\\s+bed\\b)`;

/** "must be" / "can't be" / "cannot be" + a deduction complement in a lower-case sentence (apostrophes folded). */
export const hasMustCantDeduction = (s: string): boolean => new RegExp(`\\b(?:must|can't|cannot|can\\s+not)\\s+be\\s+${DEDUCTION_COMPLEMENT}`).test(s);
/** "mustn't be" / "must not be" + a deduction complement: a rule word used for a deduction (should be can't be). */
export const hasMustntDeduction = (s: string): boolean => new RegExp(`\\b(?:mustn't|must\\s+not)\\s+be\\s+${DEDUCTION_COMPLEMENT}`).test(s);

/**
 * The month May is not the modal: a capital "May" inside a sentence, or a sentence that starts with "May" not followed by a subject ("May is hot")
 * is rewritten to "maymonth", so that only "may" (lower case) and "May I / we / you ...?" remain. Works on the raw text (case matters).
 */
export function markMonthMay(raw: string): string {
  return raw
    .replace(/[’]/g, "'")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((x) => x.trim().replace(/(?<=\S\s)\bMay\b/g, "maymonth").replace(/^May\b(?!\s+(?:I|we|you|he|she|it|they|be)\b)/, "maymonth"))
    .join(" \n");
}
/** might / mightn't or the modal may in a raw sentence. */
export const hasMightMay = (raw: string): boolean => /\b(?:might|mightn't|may)\b/i.test(markMonthMay(raw).replace(/maymonth/g, ""));
