// Bonus word decks ("ชุดคำเสริม"): the rest of the Oxford 3000, learned outside the 365 lessons (docs/VOCABULARY.md 8).
// Client-safe: plain constants and pure helpers only. The owner may change these numbers; nothing else hard-codes them.

/** The decks, lowest first. A deck = one file `content/vocab/oxford-3000-bonus/<level lower-case>.json`. */
export const BONUS_LEVELS = ["A1", "A2", "B1", "B2"] as const;
export type BonusLevel = (typeof BONUS_LEVELS)[number];

/**
 * A deck opens when the lesson of this day is finished (the end of the course phase of the same level; docs/CURRICULUM.md).
 * The previous deck does not have to be started.
 */
export const BONUS_UNLOCK_AFTER_DAY: Readonly<Record<BonusLevel, number>> = { A1: 60, A2: 150, B1: 270, B2: 365 };

/** How many new words one tap on "เรียนคำใหม่" teaches (the learner may tap again: no daily limit). */
export const BONUS_BATCH_SIZE = 10;

/** The folder under content/vocab/ that holds the decks. */
export const BONUS_DIR = "oxford-3000-bonus";

/** The deck level of a vocab file path (`.../oxford-3000-bonus/a2.json` -> "A2"), null for any other file. */
export function bonusFileLevel(file: string): BonusLevel | null {
  const m = /(?:^|\/)oxford-3000-bonus\/([^/]+)\.json$/.exec(file.replace(/\\/g, "/"));
  if (!m) return null;
  const level = m[1].toUpperCase();
  return (BONUS_LEVELS as readonly string[]).includes(level) ? (level as BonusLevel) : null;
}

/** True for any file inside the bonus folder (also a misnamed one, which the validator reports). */
export const isBonusFile = (file: string): boolean => /(?:^|\/)oxford-3000-bonus\//.test(file.replace(/\\/g, "/"));
