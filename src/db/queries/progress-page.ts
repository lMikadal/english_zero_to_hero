// What the progress page (/progress) shows. Read only: it never writes (not even the missing review cards the home page
// creates), so opening the page cannot change any number. The numbers come from the formulas in src/lib/progress.
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { getCheckpoint, getLesson, vocabReader } from "@/lib/content/repo";
import { weakPointLabel, type WeakPointLabel } from "@/lib/progress/labels";
import { buildProgressOverview, type ProgressOverview } from "@/lib/progress/overview";
import type { Angle } from "@/lib/progress/weakness";
import { checkpointSummary } from "@/lib/checkpoints/score";
import { COURSE_DAYS } from "@/lib/progress/config";
import { localDate, resolveTimeZone } from "@/lib/progress/dates";
import { activityRangeStart, buildProgressHistory, type ProgressHistory } from "@/lib/progress/history";
import { activityDays, attempts, streaks } from "../schema";
import type { DbOrTx } from "../types";
import { listCheckpointResults, type CheckpointContent } from "./checkpoints";
import { getProfile, listProgress } from "./progress";
import { listCards, listReviews } from "./srs";

export type ProgressPageData = Omit<ProgressOverview, "weakPoints"> & {
  /** Every monthly test with at least one finished sitting, in afterDay order. `best` is a fraction 0..1. */
  checkpoints: { afterDay: number; best: number; passed: boolean; sittings: number }[];
  weakPoints: { angle: Angle; key: string; label: WeakPointLabel; errorRate: number }[];
  /** The history charts (docs/PROGRESS.md section 5.1). */
  history: ProgressHistory;
};

/** Where words, sounds and checkpoint files come from: content/ by default, a small fake in tests. */
export type ProgressPageContent = CheckpointContent & {
  vocab(id: string): { word: string; oxford: { list: "3000" | "5000" | "none"; level: string } } | null;
  phonemeIpa(code: string): string | null;
};

/** The IPA of each phoneme code, from the first lesson whose phoneme_intro teaches it. Built on first use only. */
function lessonPhonemeIpa(): (code: string) => string | null {
  let map: Map<string, string> | null = null;
  return (code) => {
    if (!map) {
      map = new Map();
      for (let day = 1; day <= COURSE_DAYS; day++) {
        try {
          for (const section of getLesson(day)?.sections ?? []) {
            for (const ex of section.exercises) if (ex.type === "phoneme_intro" && !map.has(ex.phoneme)) map.set(ex.phoneme, ex.ipa);
          }
        } catch {
          // a broken lesson file only loses its sounds; content:validate reports it
        }
      }
    }
    return map.get(code) ?? null;
  };
}

export function repoProgressContent(): ProgressPageContent {
  const read = vocabReader();
  return {
    getCheckpoint,
    vocab: (id) => {
      const v = read(id);
      return v ? { word: v.word, oxford: v.oxford } : null;
    },
    phonemeIpa: lessonPhonemeIpa(),
  };
}

/** The learner's active days (activity_days, the streak's rule) from `from` to `to` inclusive (YYYY-MM-DD), oldest first. */
export async function listActivityDays(db: DbOrTx, userId: string, from: string, to: string): Promise<string[]> {
  const rows = await db
    .select({ d: activityDays.localDate })
    .from(activityDays)
    .where(and(eq(activityDays.userId, userId), gte(activityDays.localDate, from), lte(activityDays.localDate, to)))
    .orderBy(asc(activityDays.localDate));
  return rows.map((r) => r.d);
}

export async function getProgressPage(db: DbOrTx, userId: string, now: Date, content: ProgressPageContent = repoProgressContent()): Promise<ProgressPageData> {
  const profile = await getProfile(db, userId);
  const today = localDate(now, resolveTimeZone(profile.timezone));
  const [progressRows, cards, reviews, results, [streakRow], attemptRows, activeDates] = await Promise.all([
    listProgress(db, userId),
    listCards(db, userId),
    listReviews(db, userId),
    listCheckpointResults(db, userId),
    db.select().from(streaks).where(eq(streaks.userId, userId)),
    db
      .select({
        day: attempts.day, skill: attempts.skill, exerciseType: attempts.exerciseType, correct: attempts.correct, score: attempts.score,
        attemptNo: attempts.attemptNo, tags: attempts.tags, source: attempts.source, sessionId: attempts.sessionId, createdAt: attempts.createdAt,
      })
      .from(attempts)
      .where(eq(attempts.userId, userId)),
    // the only query the charts add: the other series reuse the progress rows, cards and attempts read above
    listActivityDays(db, userId, activityRangeStart(today), today),
  ]);

  const result = buildProgressOverview({
    now,
    startDate: profile.startDate,
    timeZone: profile.timezone,
    progress: progressRows,
    cards,
    reviews,
    vocab: (id) => {
      const v = content.vocab(id);
      return v ? { id, oxford: v.oxford } : null;
    },
    checkpoints: results,
    streak: streakRow ?? null,
    attempts: attemptRows,
  });

  const lookups = { word: (id: string) => content.vocab(id)?.word ?? null, ipa: (code: string) => content.phonemeIpa(code) };
  return {
    ...result,
    checkpoints: checkpointSummary(results).map((c) => ({ afterDay: c.afterDay, best: c.best, passed: c.passed, sittings: c.sittings })),
    weakPoints: result.weakPoints.map((p) => ({ angle: p.angle, key: p.key, label: weakPointLabel(p, lookups), errorRate: p.errorRate })),
    history: buildProgressHistory({
      now,
      timeZone: profile.timezone,
      activeDates,
      progress: progressRows,
      attempts: attemptRows,
      cards,
      isWord: (id) => content.vocab(id) !== null,
    }),
  };
}

