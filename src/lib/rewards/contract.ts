// The rewards API contract shared by the server (POST /api/rewards/check-in, /pieces, /guess) and the client (home page,
// rewards page, offline queue). Client-safe: must not import node:*, src/db or the content loader.
import { z } from "zod";
import { isoTimestamp } from "@/lib/attempts/contract";
import type { JigsawShape } from "@/lib/content/jigsaw-schema";
import { GUESS_MAX_CHARS, MAX_PICTURES, PIECES_PER_PICTURE } from "./config";
import type { LevelProgress } from "./level";
import type { PictureStatus } from "./pictures";

export const API_REWARDS = { checkIn: "/api/rewards/check-in", pieces: "/api/rewards/pieces", guess: "/api/rewards/guess" } as const;

/** The totals every rewards response carries. */
export type RewardsTotals = { balance: number; lifetime: number; level: number };

/**
 * "I checked in": `id` is the client's request id (the queue may resend it), `checkedInAt` the device's clock. The server
 * clamps the time and takes its local date in the learner's zone; one check-in per local date.
 */
export const checkInRequestSchema = z.strictObject({ id: z.uuid(), checkedInAt: isoTimestamp });
export type CheckInRequest = z.infer<typeof checkInRequestSchema>;
/**
 * `created`: false when that local date already had a check-in (nothing written, no point given), and for a resend of an
 * id already stored for this learner: then `localDate` is the date that id was stored for.
 */
export type CheckInResponse = { localDate: string; created: boolean; rewards: RewardsTotals };
/** 400 `invalid_body`; 409 `id_conflict` (the id is already used by another learner's row: never expected with uuids). */
export type CheckInError = "invalid_body" | "id_conflict";

const pictureNumber = z.number().int().min(1).max(MAX_PICTURES);

/** "Open this piece of picture `picture`": the client never sends a price; the server charges PIECE_COST and freezes it on the row. */
export const pieceRequestSchema = z.strictObject({
  id: z.uuid(),
  picture: pictureNumber,
  piece: z.number().int().min(0).max(PIECES_PER_PICTURE - 1),
});
export type PieceRequest = z.infer<typeof pieceRequestSchema>;
/**
 * `duplicate`: that piece was already open (no charge), or the id was already stored (then picture/piece are the stored
 * ones). `piecesOpen`: every piece of that picture now open, ascending.
 */
export type PieceResponse = { status: "created" | "duplicate"; picture: number; piece: number; piecesOpen: number[]; rewards: RewardsTotals };
/**
 * 409 `insufficient_points` | `not_current_picture` (not the picture the learner works on: solved, later, or there is none
 * now) | `no_picture` (no picture with that number in content/jigsaw/) | `id_conflict` (the id is already used by another
 * learner's row); 400 `invalid_body`.
 */
export type PieceError = "insufficient_points" | "not_current_picture" | "no_picture" | "id_conflict" | "invalid_body";

/**
 * "Is this the word?" Never through the offline queue: the learner needs the answer now. `id` is the request id: the same
 * id again answers the same right guess (a wrong guess is not stored, so its id can be used again).
 */
export const guessRequestSchema = z.strictObject({
  id: z.uuid(),
  picture: pictureNumber,
  guess: z.string().max(GUESS_MAX_CHARS).refine((g) => g.trim() !== "", { message: "empty guess" }),
});
export type GuessRequest = z.infer<typeof guessRequestSchema>;
/** Right: the answer is revealed with the next current picture (null: none now; getRewards says why). */
export type GuessResponse =
  | { correct: false }
  | { correct: true; picture: number; word: string; meaningTh: string; nextPicture: number | null; rewards: RewardsTotals };
/** 409 `not_current_picture` | `no_picture` | `already_solved` (solved before, under another id) | `id_conflict`; 400 `invalid_body`. */
export type GuessError = "not_current_picture" | "no_picture" | "already_solved" | "id_conflict" | "invalid_body";

/**
 * One picture as the client may see it (getPictureView, src/lib/server/jigsaw-view.ts): the drawing always (the screen clips
 * it into pieces), the answer only once solved.
 */
export type PictureView =
  | { n: number; solved: false; shapes: JigsawShape[] }
  | { n: number; solved: true; word: string; meaningTh: string; shapes: JigsawShape[] };

/** A solved picture: when, and how many pieces were open then (fewer = fewer points spent). */
export type SolvedPicture = { n: number; piecesOpen: number; solvedAt: string };

/** Everything the screens show (getRewards in src/db/queries/rewards.ts). All derived from rows; nothing is a stored total. */
export type RewardsState = RewardsTotals & {
  /** points from lessons: 5 x lessons done */
  lessonPoints: number;
  /** points from check-ins: 1 x check-in rows */
  checkInPoints: number;
  /** sum of `jigsaw_pieces.cost` (every piece ever bought, solved pictures too) */
  spent: number;
  progress: LevelProgress;
  /** the learner's local date now */
  today: string;
  checkedInToday: boolean;
  /** the current picture, or why there is none (docs/PROGRESS.md section 8) */
  picture: PictureStatus;
  /** pieces open on the current picture, ascending; [] when there is none */
  piecesOpen: number[];
  /** solved pictures, by n */
  solved: SolvedPicture[];
};
