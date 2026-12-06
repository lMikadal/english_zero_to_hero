// Reads for the weakness drills (docs/PROGRESS.md 3.1). Read only: drills write nothing but their attempts, through
// POST /api/attempts like every other answer.
import { and, eq, inArray, ne } from "drizzle-orm";
import type { DrillData } from "@/lib/drills/session";
import { attempts } from "../schema";
import type { DbOrTx } from "../types";
import { listDoneDays } from "./practice";
import { listAgainReviews } from "./srs";

/**
 * What drill sets are built from, for one learner: finished days and every answer (only the columns the formulas read; the
 * status of a weakness needs its whole history, so no time limit). Vocabulary reviews only when asked (`reviewsBefore`: only
 * vocab sets use them), and only the "Again" ones made before that time (the lapses).
 */
export async function loadDrillData(db: DbOrTx, userId: string, timeZone: string, opts: { reviewsBefore?: Date } = {}): Promise<DrillData> {
  const [done, rows, reviews] = await Promise.all([
    listDoneDays(db, userId),
    db
      .select({
        exerciseId: attempts.exerciseId, day: attempts.day, skill: attempts.skill, exerciseType: attempts.exerciseType, correct: attempts.correct,
        score: attempts.score, attemptNo: attempts.attemptNo, tags: attempts.tags, source: attempts.source, sessionId: attempts.sessionId,
        createdAt: attempts.createdAt,
      })
      .from(attempts)
      .where(eq(attempts.userId, userId)),
    opts.reviewsBefore ? listAgainReviews(db, userId, opts.reviewsBefore) : Promise.resolve([]),
  ]);
  return { userId, timeZone, doneDays: done.map((d) => ({ day: d.day, completedAt: d.completedAt })), attempts: rows, reviews };
}

/** The stored grade of each of these attempt ids of the user (a resent drill answer is a duplicate, whatever else changed). */
export async function storedGrades(db: DbOrTx, userId: string, ids: readonly string[]): Promise<Map<string, { correct: boolean; score: number | null }>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: attempts.id, correct: attempts.correct, score: attempts.score })
    .from(attempts)
    .where(and(eq(attempts.userId, userId), inArray(attempts.id, [...ids])));
  return new Map(rows.map((r) => [r.id, { correct: r.correct, score: r.score }]));
}

/** Whether the exercise already has a drill or retest answer (another attempt id) in this session. */
export async function answeredInDrillSession(db: DbOrTx, userId: string, sessionId: string, exerciseId: string, exceptId: string): Promise<boolean> {
  const rows = await db
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(eq(attempts.userId, userId), eq(attempts.sessionId, sessionId), eq(attempts.exerciseId, exerciseId), inArray(attempts.source, ["drill", "retest"]), ne(attempts.id, exceptId)))
    .limit(1);
  return rows.length > 0;
}
