// Reads for the weakness drills (docs/PROGRESS.md 3.1). Read only: drills write nothing but their attempts, through
// POST /api/attempts like every other answer.
import { eq } from "drizzle-orm";
import type { DrillData } from "@/lib/drills/session";
import { attempts } from "../schema";
import type { DbOrTx } from "../types";
import { listDoneDays } from "./practice";
import { listReviews } from "./srs";

/** Everything a drill set is built from, for one learner: finished days, every answer, every vocabulary review. */
export async function loadDrillData(db: DbOrTx, userId: string, timeZone: string): Promise<DrillData> {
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
    listReviews(db, userId),
  ]);
  return { userId, timeZone, doneDays: done.map((d) => ({ day: d.day, completedAt: d.completedAt })), attempts: rows, reviews };
}
