// POST /api/rewards/check-in, /pieces and /guess (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์", docs/ARCHITECTURE.md 4).
// All are idempotent by the client's request id (the offline queue may resend a check-in or a piece; a guess screen may
// retry). An id already stored for THIS learner is a request already handled: it answers from the stored row (check-in:
// created:false with the stored date; piece: duplicate with the stored picture/piece; guess: the same right answer),
// whatever the new body says, and writes nothing. An id stored for ANOTHER learner (never expected with uuids) answers 409
// id_conflict instead of a unique-violation 500.
import { getProfile } from "@/db/queries/progress";
import { findCheckInById, findPieceById, findSolvedById, getRewards, insertCheckIn, insertPiece, insertSolved, isSolved, piecesOf } from "@/db/queries/rewards";
import { withTransactionRetry } from "@/db/queries/tx";
import type { DbOrTx, Tx } from "@/db/types";
import type { JigsawPicture } from "@/lib/content/jigsaw-schema";
import { getJigsawCollection } from "@/lib/content/repo";
import { localDate, resolveTimeZone } from "@/lib/progress/dates";
import { PIECE_COST } from "@/lib/rewards/config";
import { checkInRequestSchema, guessRequestSchema, pieceRequestSchema, type CheckInResponse, type GuessResponse, type PieceResponse, type RewardsState, type RewardsTotals } from "@/lib/rewards/contract";
import { isRightGuess } from "@/lib/rewards/guess";
import type { HandlerDeps, HandlerResult } from "./attempts-handler";
import { clampTimestamp, timestampFloor } from "./clamp";

/** The totals only. They never depend on the pictures, so an empty collection is passed: a broken picture file can never break a check-in. */
const totals = async (db: DbOrTx, userId: string, now: Date): Promise<RewardsTotals> => {
  const { balance, lifetime, level } = await getRewards(db, userId, now, []);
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

/** What the handlers need of a picture: its number, day and answer (never its drawing). */
export type PictureEntry = Pick<JigsawPicture, "n" | "fromDay" | "word" | "accept" | "meaningTh">;
/** The picture collection; a test seam (default: content/jigsaw/, which throws when the collection is broken). */
export type PictureSource = { list(): readonly PictureEntry[] };
const repoPictures: PictureSource = { list: () => getJigsawCollection() };

const pick = ({ balance, lifetime, level }: RewardsTotals): RewardsTotals => ({ balance, lifetime, level });
const isCurrent = (state: RewardsState, picture: number) => state.picture.status === "open" && state.picture.n === picture;
const notCurrent = { status: 409, body: { error: "not_current_picture" } } as const;
const noPicture = { status: 409, body: { error: "no_picture" } } as const;

/**
 * Buys one piece of the CURRENT picture in ONE transaction: the profile row is locked FOR UPDATE first (the lock order of
 * lesson completion), so purchases and guesses of the same learner run one after the other and the balance and the current
 * picture are read inside the lock (getRewards with the transaction; it takes no lock itself). Then: a resend of a stored
 * id -> the picture exists -> it is the current picture -> already open (duplicate, no charge) -> balance >= PIECE_COST ->
 * insert with the price frozen on the row.
 */
export async function handleBuyPiece(body: unknown, { db, userId, now, pictures = repoPictures }: HandlerDeps & { pictures?: PictureSource }): Promise<HandlerResult<PieceResponse>> {
  const parsed = pieceRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };
  const { id, picture, piece } = parsed.data;
  // File I/O outside the transaction: no lock is held while reading. A broken collection throws: a 500, which the offline
  // queue retries, where a 409 no_picture would make it drop the purchase for a content bug.
  const list = pictures.list();

  return withTransactionRetry(db, async (tx): Promise<HandlerResult<PieceResponse>> => {
    await getProfile(tx, userId, { lock: "update" });

    const stored = await findPieceById(tx, id);
    if (stored && stored.userId !== userId) return idConflict;
    if (stored) {
      const state = await getRewards(tx, userId, now, list);
      return { status: 200, body: { status: "duplicate", picture: stored.picture, piece: stored.piece, piecesOpen: await piecesOf(tx, userId, stored.picture), rewards: pick(state) } };
    }

    if (!list.some((p) => p.n === picture)) return noPicture;
    const state = await getRewards(tx, userId, now, list);
    if (!isCurrent(state, picture)) return notCurrent;
    if (state.piecesOpen.includes(piece)) return { status: 200, body: { status: "duplicate", picture, piece, piecesOpen: state.piecesOpen, rewards: pick(state) } };
    if (state.balance < PIECE_COST) return { status: 409, body: { error: "insufficient_points" } };

    // under the profile lock nothing of this learner can have changed; a false here is the id taken by another learner
    if (!(await insertPiece(tx, { userId, id, picture, piece, cost: PIECE_COST, boughtAt: now }))) return idConflict;
    const after = await getRewards(tx, userId, now, list);
    return { status: 200, body: { status: "created", picture, piece, piecesOpen: after.piecesOpen, rewards: pick(after) } };
  });
}

/**
 * Guesses the word of the CURRENT picture, under the same profile lock as buying a piece (so a purchase at the same moment
 * is either counted in pieces_open or refused as not_current_picture). Order: a resend of a stored id (the same right answer
 * again) -> the picture exists -> already solved (409, a new id) -> it is the current picture -> wrong: {correct:false},
 * nothing stored -> right: one jigsaw_solved row with the pieces open now, then the next current picture, read in the same
 * transaction.
 */
export async function handleGuess(body: unknown, { db, userId, now, pictures = repoPictures }: HandlerDeps & { pictures?: PictureSource }): Promise<HandlerResult<GuessResponse>> {
  const parsed = guessRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };
  const { id, picture, guess } = parsed.data;
  const list = pictures.list();
  const right = async (tx: Tx, entry: PictureEntry): Promise<HandlerResult<GuessResponse>> => {
    const after = await getRewards(tx, userId, now, list);
    const nextPicture = after.picture.status === "open" ? after.picture.n : null;
    return { status: 200, body: { correct: true, picture: entry.n, word: entry.word, meaningTh: entry.meaningTh, nextPicture, rewards: pick(after) } };
  };

  return withTransactionRetry(db, async (tx): Promise<HandlerResult<GuessResponse>> => {
    await getProfile(tx, userId, { lock: "update" });

    const stored = await findSolvedById(tx, id);
    if (stored && stored.userId !== userId) return idConflict;
    if (stored) {
      const entry = list.find((p) => p.n === stored.picture);
      return entry ? right(tx, entry) : noPicture; // the picture left the collection since: nothing to reveal
    }

    const entry = list.find((p) => p.n === picture);
    if (!entry) return noPicture;
    if (await isSolved(tx, userId, picture)) return { status: 409, body: { error: "already_solved" } };
    const state = await getRewards(tx, userId, now, list);
    if (!isCurrent(state, picture)) return notCurrent;
    if (!isRightGuess(guess, entry.word, entry.accept)) return { status: 200, body: { correct: false } };

    // under the profile lock the picture cannot have been solved meanwhile; a false here is the id taken by another learner
    if (!(await insertSolved(tx, { userId, id, picture, piecesOpen: state.piecesOpen.length, solvedAt: now }))) return idConflict;
    return right(tx, entry);
  });
}
