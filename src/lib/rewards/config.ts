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
/** Word pictures are numbered 1..MAX_PICTURES (`n` in content/jigsaw/NNN-<word>.json, a 3-digit file name). */
export const MAX_PICTURES = 999;
/** The longest guess the server reads (the longest word or phrase a picture can have is shorter). */
export const GUESS_MAX_CHARS = 40;
