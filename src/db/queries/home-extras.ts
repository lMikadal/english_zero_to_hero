// The two home-page numbers that come from the progress formulas: the estimated level and the score of the lesson finished
// last. Read only. The level is computed by the same function as /progress (buildProgressOverview), so the two pages agree.
import { eq } from "drizzle-orm";
import type { EstimatedLevel } from "@/lib/progress/cefr";
import { localDate, resolveTimeZone } from "@/lib/progress/dates";
import { buildProgressOverview } from "@/lib/progress/overview";
import { streaks } from "../schema";
import type { DbOrTx } from "../types";
import { listCheckpointResults } from "./checkpoints";
import { getProfile, listProgress } from "./progress";
import { repoProgressContent, type ProgressPageContent } from "./progress-page";
import { listCards, listReviews } from "./srs";

export type HomeExtras = {
  level: EstimatedLevel;
  /** The done lesson with a score that was finished last (a replay never changes a lesson's score). `score` is 0..1. */
  latestScore: { day: number; score: number } | null;
  /**
   * The day of the lesson finished last when it was finished today in the learner's time zone, else null. A review or a
   * practice set alone also makes today active, so this is what tells the home page that today's LESSON is done.
   */
  finishedToday: number | null;
};

export async function getHomeExtras(db: DbOrTx, userId: string, now: Date, content: ProgressPageContent = repoProgressContent()): Promise<HomeExtras> {
  const profile = await getProfile(db, userId);
  const [progressRows, cards, reviews, results, [streakRow]] = await Promise.all([
    listProgress(db, userId),
    listCards(db, userId),
    listReviews(db, userId),
    listCheckpointResults(db, userId),
    db.select().from(streaks).where(eq(streaks.userId, userId)),
  ]);

  const overview = buildProgressOverview({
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
    attempts: [], // only the weak points read the answers, and the home page takes those from getWeakPointsSummary
  });

  let latest: { day: number; score: number; at: number } | null = null;
  let lastDone: { day: number; at: Date } | null = null;
  for (const row of progressRows) {
    if (row.status !== "done" || row.completedAt === null) continue;
    const at = row.completedAt.getTime();
    if (lastDone === null || at > lastDone.at.getTime() || (at === lastDone.at.getTime() && row.day > lastDone.day)) lastDone = { day: row.day, at: row.completedAt };
    if (row.score === null) continue;
    if (latest === null || at > latest.at || (at === latest.at && row.day > latest.day)) latest = { day: row.day, score: row.score, at };
  }
  const zone = resolveTimeZone(profile.timezone);
  const finishedToday = lastDone !== null && localDate(lastDone.at, zone) === localDate(now, zone) ? lastDone.day : null;

  return { level: overview.cefr.level, latestScore: latest && { day: latest.day, score: latest.score }, finishedToday };
}
