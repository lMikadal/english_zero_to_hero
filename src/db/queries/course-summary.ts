// What the course summary page (/progress/summary) shows: the whole course in a few numbers. Read only. Words, level, streak
// and checkpoints come from the same function as /progress (getProgressPage), so the two pages cannot disagree.
import { and, count, eq } from "drizzle-orm";
import { CHECKPOINT_INTERVAL } from "@/lib/content/checkpoint-schema";
import type { EstimatedLevel } from "@/lib/progress/cefr";
import { COURSE_DAYS } from "@/lib/progress/config";
import { localDate, resolveTimeZone } from "@/lib/progress/dates";
import { activityDays } from "../schema";
import type { DbOrTx } from "../types";
import { getProfile, listProgress } from "./progress";
import { getProgressPage, repoProgressContent, type ProgressPageContent } from "./progress-page";

export type CourseSummary = {
  /** profiles.start_date, "YYYY-MM-DD" */
  startDate: string;
  /** The learner's local date day 365 was finished on, or null. */
  finishedOn: string | null;
  courseComplete: boolean;
  lessonsDone: number;
  totalLessons: number;
  /** Every day with activity (activity_days: the streak's rule), over the whole course. */
  activeDays: number;
  longestStreak: number;
  /** Mean of the scores of finished lessons that have one (0..1), or null when none has. */
  averageScore: number | null;
  words: { known: number; learned: number };
  /** `sat`: monthly tests with at least one finished sitting; `passed`: those whose best sitting passed. */
  checkpoints: { passed: number; sat: number; total: number };
  level: EstimatedLevel;
};

export async function getCourseSummary(db: DbOrTx, userId: string, now: Date, content: ProgressPageContent = repoProgressContent()): Promise<CourseSummary> {
  const [profile, page, rows, [active]] = await Promise.all([
    getProfile(db, userId),
    getProgressPage(db, userId, now, content),
    listProgress(db, userId),
    db.select({ n: count() }).from(activityDays).where(and(eq(activityDays.userId, userId))),
  ]);
  const done = rows.filter((r) => r.status === "done");
  const scores = done.flatMap((r) => (r.score === null ? [] : [r.score]));
  const last = done.find((r) => r.day === COURSE_DAYS);
  return {
    startDate: profile.startDate,
    finishedOn: last?.completedAt ? localDate(last.completedAt, resolveTimeZone(profile.timezone)) : null,
    courseComplete: last !== undefined,
    lessonsDone: done.length,
    totalLessons: COURSE_DAYS,
    activeDays: active?.n ?? 0,
    longestStreak: page.streak.longest,
    averageScore: scores.length === 0 ? null : scores.reduce((a, b) => a + b, 0) / scores.length,
    words: { known: page.words.known, learned: page.words.learned },
    checkpoints: { passed: page.checkpoints.filter((c) => c.passed).length, sat: page.checkpoints.length, total: Math.floor(COURSE_DAYS / CHECKPOINT_INTERVAL) },
    level: page.cefr.level,
  };
}
