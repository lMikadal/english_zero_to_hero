// POST /api/rewards/check-in and POST /api/rewards/pieces (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์", docs/ARCHITECTURE.md 4).
// Both are idempotent by the client's request id (the offline queue may resend). An id already stored for THIS learner is
// a request already handled: it answers from the stored row (check-in: created:false with the stored date; piece:
// duplicate with the stored week/piece), whatever the new body says, and writes nothing. An id stored for ANOTHER learner
// (never expected with uuids) answers 409 id_conflict instead of a unique-violation 500.
import { getProfile } from "@/db/queries/progress";
import { findCheckInById, findPieceById, getRewards, insertCheckIn, insertPiece } from "@/db/queries/rewards";
import { withTransactionRetry } from "@/db/queries/tx";
import type { DbOrTx } from "@/db/types";
import { hasJigsawPicture } from "@/lib/content/repo";
import { localDate, resolveTimeZone } from "@/lib/progress/dates";
import { PIECE_COST } from "@/lib/rewards/config";
import { checkInRequestSchema, pieceRequestSchema, type CheckInResponse, type PieceResponse, type RewardsTotals } from "@/lib/rewards/contract";
import { isPictureComplete, isPictureUnlocked } from "@/lib/rewards/unlock";
import type { HandlerDeps, HandlerResult } from "./attempts-handler";
import { clampTimestamp, timestampFloor } from "./clamp";

const totals = async (db: DbOrTx, userId: string, now: Date): Promise<RewardsTotals> => {
  const { balance, lifetime, level } = await getRewards(db, userId, now);
  return { balance, lifetime, level };
};
const idConflict = { status: 409, body: { error: "id_conflict" } } as const;

/**
 * One check-in per local date: the client's clock clamped to [floor, now] (as a lesson completion), then its date in the
 * learner's zone. Never touches the streak or `activity_days`. Two check-ins of the same date at once: the PK makes the
 * second insert wait and do nothing, so it answers created:false.
 */
export async function handleCheckIn(body: unknown, { db, userId, now }: HandlerDeps): Promise<HandlerResult<CheckInResponse>> {
  const parsed = checkInRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };
  const { id, checkedInAt } = parsed.data;

  return withTransactionRetry(db, async (tx): Promise<HandlerResult<CheckInResponse>> => {
    const handled = async (): Promise<HandlerResult<CheckInResponse> | null> => {
      const stored = await findCheckInById(tx, id);
      if (!stored) return null;
      if (stored.userId !== userId) return idConflict;
      return { status: 200, body: { localDate: stored.localDate, created: false, rewards: await totals(tx, userId, now) } };
    };
    const before = await handled();
    if (before) return before;

    const profile = await getProfile(tx, userId);
    const tz = resolveTimeZone(profile.timezone);
    const at = clampTimestamp(checkedInAt, now, timestampFloor(now, profile.startDate, tz));
    const date = localDate(at, tz);
    const created = await insertCheckIn(tx, { userId, id, localDate: date, checkedInAt: at });
    if (!created) {
      // the date already had a check-in, or the same id was stored meanwhile (a concurrent resend)
      const after = await handled();
      if (after) return after;
    }
    return { status: 200, body: { localDate: date, created, rewards: await totals(tx, userId, now) } };
  });
}

/** Whether a picture file exists for a week; a test seam (default: content/jigsaw/). */
export type PictureSource = { hasPicture(week: number): boolean };
const repoPictures: PictureSource = { hasPicture: (week) => hasJigsawPicture(week) };

function pictureExists(week: number, pictures: PictureSource): boolean {
  try {
    return pictures.hasPicture(week);
  } catch (err) {
    console.error(`[rewards] the picture of week ${week} failed to load:`, err);
    return false;
  }
}

/**
 * Buys one piece in ONE transaction: the profile row is locked FOR UPDATE first (the lock order of lesson completion), so
 * two purchases of the same learner run one after the other and the balance is read inside the lock (getRewards with the
 * transaction; it takes no lock itself). Then: a resend of a stored id -> picture exists -> picture unlocked -> already
 * owned (duplicate, no charge) -> balance >= PIECE_COST -> insert with the price frozen on the row.
 */
export async function handleBuyPiece(body: unknown, { db, userId, now, pictures = repoPictures }: HandlerDeps & { pictures?: PictureSource }): Promise<HandlerResult<PieceResponse>> {
  const parsed = pieceRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };
  const { id, week, piece } = parsed.data;
  const exists = pictureExists(week, pictures); // file I/O outside the transaction: no lock is held while reading it

  return withTransactionRetry(db, async (tx): Promise<HandlerResult<PieceResponse>> => {
    const profile = await getProfile(tx, userId, { lock: "update" });

    const stored = await findPieceById(tx, id);
    if (stored && stored.userId !== userId) return idConflict;
    if (stored) {
      const state = await getRewards(tx, userId, now);
      const { balance, lifetime, level } = state;
      return { status: 200, body: { status: "duplicate", week: stored.week, piece: stored.piece, pictureComplete: isPictureComplete(state.piecesByWeek, stored.week), rewards: { balance, lifetime, level } } };
    }

    if (!exists) return { status: 409, body: { error: "no_picture" } };
    const state = await getRewards(tx, userId, now);
    if (!isPictureUnlocked(week, state.piecesByWeek, profile.currentDay)) return { status: 409, body: { error: "locked_picture" } };
    if (state.piecesByWeek[week]?.includes(piece)) {
      const { balance, lifetime, level } = state;
      return { status: 200, body: { status: "duplicate", week, piece, pictureComplete: isPictureComplete(state.piecesByWeek, week), rewards: { balance, lifetime, level } } };
    }
    if (state.balance < PIECE_COST) return { status: 409, body: { error: "insufficient_points" } };

    // under the profile lock nothing of this learner can have changed; a false here is the id taken by another learner
    if (!(await insertPiece(tx, { userId, id, week, piece, cost: PIECE_COST, boughtAt: now }))) return idConflict;
    const after = await getRewards(tx, userId, now);
    return { status: 200, body: { status: "created", week, piece, pictureComplete: isPictureComplete(after.piecesByWeek, week), rewards: { balance: after.balance, lifetime: after.lifetime, level: after.level } } };
  });
}
