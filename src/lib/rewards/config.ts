// Points, level and jigsaw numbers (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์"). Client-safe: plain constants only.
// The owner decided these numbers (2026-12-10); nothing else hard-codes them.

/** One check-in (the home button, once per local date; also each past `activity_days` date, by the backfill). */
export const POINTS_PER_CHECK_IN = 1;
/** One finished lesson (a `progress` row with status `done`). Derived, never written. */
export const POINTS_PER_LESSON = 5;
/** The price of one jigsaw piece, frozen on the row at purchase (`jigsaw_pieces.cost`). */
export const PIECE_COST = 4;
/** One picture = a 3x3 board. Pieces are numbered 0..8. */
export const PIECES_PER_PICTURE = 9;
/** One picture per course week: days 1..365 are weeks 1..53 (week 53 holds day 365 only). */
export const PICTURE_WEEKS = 53;
/** Days in one course week (picture N opens on day 7(N-1)+1). */
export const DAYS_PER_WEEK = 7;

/** Where a check-in row came from. Kept equal to the CHECK on `check_ins.source`. */
export const CHECK_IN_SOURCES = ["button", "backfill"] as const;
export type CheckInSource = (typeof CHECK_IN_SOURCES)[number];
