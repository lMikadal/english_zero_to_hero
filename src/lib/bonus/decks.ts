// Which bonus decks are open, how far the learner is, and which words come next. Pure and client-safe.
import { BONUS_BATCH_SIZE, BONUS_LEVELS, BONUS_UNLOCK_AFTER_DAY, type BonusLevel } from "./config";

/** One deck as read from its file: the vocab ids in file order (the order they are learned). */
export type BonusDeck = { level: BonusLevel; ids: readonly string[] };
export type DeckStatus = { level: BonusLevel; total: number; learned: number; unlocked: boolean; unlockAfterDay: number };
export type BonusBatch = { level: BonusLevel; ids: string[] };

/** The deck opens when the lesson of its unlock day is finished. */
export function isDeckUnlocked(level: BonusLevel, doneDays: ReadonlySet<number>): boolean {
  return doneDays.has(BONUS_UNLOCK_AFTER_DAY[level]);
}

const deckOf = (decks: readonly BonusDeck[], level: BonusLevel): readonly string[] => decks.find((d) => d.level === level)?.ids ?? [];

/** One row per level, lowest first. `learned` = words of the deck in `learned` (words that have a review card). */
export function deckStatuses(decks: readonly BonusDeck[], doneDays: Iterable<number>, learned: ReadonlySet<string>): DeckStatus[] {
  const done = new Set(doneDays);
  return BONUS_LEVELS.map((level) => {
    const ids = deckOf(decks, level);
    return { level, total: ids.length, learned: ids.filter((id) => learned.has(id)).length, unlocked: isDeckUnlocked(level, done), unlockAfterDay: BONUS_UNLOCK_AFTER_DAY[level] };
  });
}

/** The next words to learn: from the lowest open deck that is not finished, in file order, at most `size`. Null when there are none. */
export function nextBatch(decks: readonly BonusDeck[], doneDays: Iterable<number>, learned: ReadonlySet<string>, size = BONUS_BATCH_SIZE): BonusBatch | null {
  const done = new Set(doneDays);
  for (const level of BONUS_LEVELS) {
    if (!isDeckUnlocked(level, done)) continue;
    const ids = deckOf(decks, level).filter((id) => !learned.has(id)).slice(0, size);
    if (ids.length > 0) return { level, ids };
  }
  return null;
}
