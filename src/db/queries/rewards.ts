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
