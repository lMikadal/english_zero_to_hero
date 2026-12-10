// Which jigsaw picture can be bought (docs/PROGRESS.md). Client-safe: pure functions of the pieces owned and the
// learner's current day, shared by the rewards page and the purchase handler.
import { DAYS_PER_WEEK, PICTURE_WEEKS, PIECES_PER_PICTURE } from "./config";

/** Piece numbers (0..8) owned, by picture week. A week with no pieces may be missing. */
export type PiecesByWeek = Readonly<Record<number, readonly number[]>>;

/** The highest picture week the calendar has opened on `currentDay`: ceil(currentDay / 7), so day 365 opens week 53. */
export const weeksOpenOnDay = (currentDay: number): number => Math.min(PICTURE_WEEKS, Math.ceil(currentDay / DAYS_PER_WEEK));

const isWeek = (week: number) => Number.isInteger(week) && week >= 1 && week <= PICTURE_WEEKS;

/** A picture is complete when all 9 pieces are owned. */
export const isPictureComplete = (owned: PiecesByWeek, week: number): boolean => (owned[week]?.length ?? 0) >= PIECES_PER_PICTURE;

/** Picture `week` can be bought when (it is picture 1 or picture week-1 is complete) and week <= ceil(currentDay / 7). */
export function isPictureUnlocked(week: number, owned: PiecesByWeek, currentDay: number): boolean {
  if (!isWeek(week)) return false;
  if (week > weeksOpenOnDay(currentDay)) return false;
  return week === 1 || isPictureComplete(owned, week - 1);
}

/**
 * The picture the learner works on: the first one that is not complete (pictures fill in order, so it is the only one that
 * can have some pieces), with whether it can be bought today. Null when all 53 are complete.
 */
export function currentPicture(owned: PiecesByWeek, currentDay: number): { week: number; unlocked: boolean } | null {
  for (let week = 1; week <= PICTURE_WEEKS; week++) {
    if (!isPictureComplete(owned, week)) return { week, unlocked: isPictureUnlocked(week, owned, currentDay) };
  }
  return null;
}
