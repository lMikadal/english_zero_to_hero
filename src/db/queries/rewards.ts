// Points, level and jigsaw pieces (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์"). Read only. Every number is derived from rows:
// lesson points from `progress` (5 x done), check-in points from `check_ins` (1 each), spent from `jigsaw_pieces.cost`.
import { and, asc, count, eq } from "drizzle-orm";
import { localDate, resolveTimeZone } from "@/lib/progress/dates";
import { POINTS_PER_CHECK_IN, POINTS_PER_LESSON } from "@/lib/rewards/config";
import type { RewardsState } from "@/lib/rewards/contract";
import { levelProgress } from "@/lib/rewards/level";
import { currentPicture, isPictureComplete } from "@/lib/rewards/unlock";
import { checkIns, jigsawPieces, progress } from "../schema";
import type { DbOrTx } from "../types";
import { getProfile } from "./progress";

/**
 * Everything the screens show. A DISPLAY read: it takes no lock, so two requests can read the same balance. A write that
 * depends on the balance (buying a piece) must lock the profile row FOR UPDATE first and call this with that transaction
 * (src/lib/server/rewards-handler.ts); never decide a purchase from a read made outside it.
 */
export async function getRewards(db: DbOrTx, userId: string, now: Date): Promise<RewardsState> {
  const profile = await getProfile(db, userId);
  const today = localDate(now, resolveTimeZone(profile.timezone));
  const [[lessons], [checks], [todayRow], pieces] = await Promise.all([
    db.select({ n: count() }).from(progress).where(and(eq(progress.userId, userId), eq(progress.status, "done"))),
    db.select({ n: count() }).from(checkIns).where(eq(checkIns.userId, userId)),
    db.select({ n: count() }).from(checkIns).where(and(eq(checkIns.userId, userId), eq(checkIns.localDate, today))),
    db
      .select({ week: jigsawPieces.week, piece: jigsawPieces.piece, cost: jigsawPieces.cost })
      .from(jigsawPieces)
      .where(eq(jigsawPieces.userId, userId))
      .orderBy(asc(jigsawPieces.week), asc(jigsawPieces.piece)),
  ]);

  const lessonPoints = POINTS_PER_LESSON * (lessons?.n ?? 0);
  const checkInPoints = POINTS_PER_CHECK_IN * (checks?.n ?? 0);
  const lifetime = lessonPoints + checkInPoints;
  const spent = pieces.reduce((sum, p) => sum + p.cost, 0);
  const piecesByWeek: Record<number, number[]> = {};
  for (const p of pieces) (piecesByWeek[p.week] ??= []).push(p.piece);
  const progressToNext = levelProgress(lifetime);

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
    piecesByWeek,
    completeWeeks: Object.keys(piecesByWeek).map(Number).filter((w) => isPictureComplete(piecesByWeek, w)).sort((a, b) => a - b),
    currentPicture: currentPicture(piecesByWeek, profile.currentDay),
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
export async function findPieceById(db: DbOrTx, id: string): Promise<{ userId: string; week: number; piece: number } | null> {
  const [row] = await db.select({ userId: jigsawPieces.userId, week: jigsawPieces.week, piece: jigsawPieces.piece }).from(jigsawPieces).where(eq(jigsawPieces.id, id));
  return row ?? null;
}

/** Inserts a bought piece with its price frozen; false when nothing was written (already owned, or the id is taken). */
export async function insertPiece(db: DbOrTx, row: { userId: string; id: string; week: number; piece: number; cost: number; boughtAt: Date }): Promise<boolean> {
  const inserted = await db.insert(jigsawPieces).values(row).onConflictDoNothing().returning({ id: jigsawPieces.id });
  return inserted.length > 0;
}
