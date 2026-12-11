// Points, level and word pictures (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์"). Read only. Every number is derived from rows:
// lesson points from `progress` (5 x done), check-in points from `check_ins` (1 each), spent from `jigsaw_pieces.cost`, the
// current picture from `jigsaw_solved` + the done lessons + the picture collection (content/jigsaw/).
import { and, asc, count, eq } from "drizzle-orm";
import { localDate, resolveTimeZone } from "@/lib/progress/dates";
import { POINTS_PER_CHECK_IN, POINTS_PER_LESSON } from "@/lib/rewards/config";
import type { RewardsState } from "@/lib/rewards/contract";
import { levelProgress } from "@/lib/rewards/level";
import { currentPicture, type PictureMeta } from "@/lib/rewards/pictures";
import { checkIns, jigsawPieces, jigsawSolved, progress } from "../schema";
import type { DbOrTx } from "../types";
import { getProfile } from "./progress";

/**
 * Everything the screens show. A DISPLAY read: it takes no lock, so two requests can read the same balance. A write that
 * depends on the balance or the current picture (buying a piece, a right guess) must lock the profile row FOR UPDATE first and
 * call this with that transaction (src/lib/server/rewards-handler.ts); never decide a write from a read made outside it.
 * `pictures`: the collection's numbers and days, REQUIRED: the caller chooses (a page passes getJigsawCollection() and decides
 * what a broken picture file means for it; the check-in passes [] because its totals never need pictures).
 */
export async function getRewards(db: DbOrTx, userId: string, now: Date, pictures: readonly PictureMeta[]): Promise<RewardsState> {
  const profile = await getProfile(db, userId);
  const today = localDate(now, resolveTimeZone(profile.timezone));
  const [doneDays, [checks], [todayRow], pieces, solvedRows] = await Promise.all([
    db.select({ day: progress.day }).from(progress).where(and(eq(progress.userId, userId), eq(progress.status, "done"))),
    db.select({ n: count() }).from(checkIns).where(eq(checkIns.userId, userId)),
    db.select({ n: count() }).from(checkIns).where(and(eq(checkIns.userId, userId), eq(checkIns.localDate, today))),
    db
      .select({ picture: jigsawPieces.picture, piece: jigsawPieces.piece, cost: jigsawPieces.cost })
      .from(jigsawPieces)
      .where(eq(jigsawPieces.userId, userId))
      .orderBy(asc(jigsawPieces.picture), asc(jigsawPieces.piece)),
    db
      .select({ n: jigsawSolved.picture, piecesOpen: jigsawSolved.piecesOpen, solvedAt: jigsawSolved.solvedAt })
      .from(jigsawSolved)
      .where(eq(jigsawSolved.userId, userId))
      .orderBy(asc(jigsawSolved.picture)),
  ]);

  const lessonPoints = POINTS_PER_LESSON * doneDays.length;
  const checkInPoints = POINTS_PER_CHECK_IN * (checks?.n ?? 0);
  const lifetime = lessonPoints + checkInPoints;
  const spent = pieces.reduce((sum, p) => sum + p.cost, 0);
  const progressToNext = levelProgress(lifetime);
  const picture = currentPicture(pictures, new Set(solvedRows.map((s) => s.n)), new Set(doneDays.map((d) => d.day)));

  return {
    lifetime,
    lessonPoints,
    checkInPoints,
    spent,
    balance: lifetime - spent,
    level: progressToNext.level,
    progress: progressToNext,
    today,
    checkedInToday: (todayRow?.n ?? 0) > 0,
    picture,
    piecesOpen: picture.status === "open" ? pieces.filter((p) => p.picture === picture.n).map((p) => p.piece) : [],
    solved: solvedRows.map((s) => ({ n: s.n, piecesOpen: s.piecesOpen, solvedAt: s.solvedAt.toISOString() })),
  };
}

/** The check-in stored under a request id (any learner's: ids are unique across the table), or null. */
export async function findCheckInById(db: DbOrTx, id: string): Promise<{ userId: string; localDate: string } | null> {
  const [row] = await db.select({ userId: checkIns.userId, localDate: checkIns.localDate }).from(checkIns).where(eq(checkIns.id, id));
  return row ?? null;
}

/** Inserts a button check-in; false when nothing was written (that local date already has one, or the id is taken). */
export async function insertCheckIn(db: DbOrTx, row: { userId: string; id: string; localDate: string; checkedInAt: Date }): Promise<boolean> {
  const inserted = await db.insert(checkIns).values({ ...row, source: "button" }).onConflictDoNothing().returning({ id: checkIns.id });
  return inserted.length > 0;
}

/** The piece stored under a request id (any learner's), or null. */
export async function findPieceById(db: DbOrTx, id: string): Promise<{ userId: string; picture: number; piece: number } | null> {
  const [row] = await db.select({ userId: jigsawPieces.userId, picture: jigsawPieces.picture, piece: jigsawPieces.piece }).from(jigsawPieces).where(eq(jigsawPieces.id, id));
  return row ?? null;
}

/** The pieces of one picture the learner has open, ascending. */
export async function piecesOf(db: DbOrTx, userId: string, picture: number): Promise<number[]> {
  const rows = await db
    .select({ piece: jigsawPieces.piece })
    .from(jigsawPieces)
    .where(and(eq(jigsawPieces.userId, userId), eq(jigsawPieces.picture, picture)))
    .orderBy(asc(jigsawPieces.piece));
  return rows.map((r) => r.piece);
}

/** Inserts a bought piece with its price frozen; false when nothing was written (already owned, or the id is taken). */
export async function insertPiece(db: DbOrTx, row: { userId: string; id: string; picture: number; piece: number; cost: number; boughtAt: Date }): Promise<boolean> {
  const inserted = await db.insert(jigsawPieces).values(row).onConflictDoNothing().returning({ id: jigsawPieces.id });
  return inserted.length > 0;
}

/** The solved picture stored under a guess request id (any learner's), or null. */
export async function findSolvedById(db: DbOrTx, id: string): Promise<{ userId: string; picture: number } | null> {
  const [row] = await db.select({ userId: jigsawSolved.userId, picture: jigsawSolved.picture }).from(jigsawSolved).where(eq(jigsawSolved.id, id));
  return row ?? null;
}

/** Whether the learner has solved picture `picture`. */
export async function isSolved(db: DbOrTx, userId: string, picture: number): Promise<boolean> {
  const [row] = await db.select({ n: count() }).from(jigsawSolved).where(and(eq(jigsawSolved.userId, userId), eq(jigsawSolved.picture, picture)));
  return (row?.n ?? 0) > 0;
}

/** Inserts a solved picture; false when nothing was written (already solved, or the id is taken). */
export async function insertSolved(db: DbOrTx, row: { userId: string; id: string; picture: number; piecesOpen: number; solvedAt: Date }): Promise<boolean> {
  const inserted = await db.insert(jigsawSolved).values(row).onConflictDoNothing().returning({ id: jigsawSolved.id });
  return inserted.length > 0;
}
