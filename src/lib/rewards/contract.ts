// The rewards API contract shared by the server (POST /api/rewards/check-in, POST /api/rewards/pieces) and the client (home
// page, rewards page, offline queue). Client-safe: must not import node:*, src/db or the content loader.
import { z } from "zod";
import { isoTimestamp } from "@/lib/attempts/contract";
import { PICTURE_WEEKS, PIECES_PER_PICTURE } from "./config";
import type { LevelProgress } from "./level";
import type { PiecesByWeek } from "./unlock";

export const API_REWARDS = { checkIn: "/api/rewards/check-in", pieces: "/api/rewards/pieces" } as const;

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

/** "Open this piece": the client never sends a price; the server charges PIECE_COST and freezes it on the row. */
export const pieceRequestSchema = z.strictObject({
  id: z.uuid(),
  week: z.number().int().min(1).max(PICTURE_WEEKS),
  piece: z.number().int().min(0).max(PIECES_PER_PICTURE - 1),
});
export type PieceRequest = z.infer<typeof pieceRequestSchema>;
/** `duplicate`: that piece was already owned (no charge), or the id was already stored (then week/piece are the stored ones). */
export type PieceResponse = { status: "created" | "duplicate"; week: number; piece: number; pictureComplete: boolean; rewards: RewardsTotals };
/**
 * 409 `insufficient_points` | `locked_picture` | `no_picture` (no picture file for that week yet) | `id_conflict` (the id is
 * already used by another learner's row); 400 `invalid_body`.
 */
export type PieceError = "insufficient_points" | "locked_picture" | "no_picture" | "id_conflict" | "invalid_body";

/** Everything the screens show (getRewards in src/db/queries/rewards.ts). All derived from rows; nothing is a stored total. */
export type RewardsState = RewardsTotals & {
  /** points from lessons: 5 x lessons done */
  lessonPoints: number;
  /** points from check-ins: 1 x check-in rows */
  checkInPoints: number;
  /** sum of `jigsaw_pieces.cost` */
  spent: number;
  progress: LevelProgress;
  /** the learner's local date now */
  today: string;
  checkedInToday: boolean;
  piecesByWeek: PiecesByWeek;
  /** weeks whose picture has all 9 pieces, ascending */
  completeWeeks: number[];
  /** the first picture not complete and whether it can be bought now; null when all 53 are complete */
  currentPicture: { week: number; unlocked: boolean } | null;
};
