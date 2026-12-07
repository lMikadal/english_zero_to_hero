// POST /api/lessons/complete: one transaction that finishes the day (docs/ARCHITECTURE.md 5.1).
import { getCheckpointGate, type CheckpointContent } from "@/db/queries/checkpoints";
import {
  advanceCurrentDay,
  computeLessonScore,
  finishProgress,
  getProfile,
  getStreak,
  listProgress,
  lockProgress,
  touchStreak,
} from "@/db/queries/progress";
import { withTransactionRetry } from "@/db/queries/tx";
import { completeLessonRequestSchema, type CompleteLessonResponse, type LessonSummary } from "@/lib/attempts/contract";
import { isDayUnlocked } from "@/lib/attempts/unlock";
import { getCheckpoint } from "@/lib/content/repo";
import { reconcileCards, repoContent, type CardContent } from "@/lib/srs/cards";
import { localDate, resolveTimeZone } from "@/lib/progress/dates";
import { lessonPlan } from "@/lib/progress/lesson-plan";
import type { HandlerDeps, HandlerResult } from "./attempts-handler";
import { clampTimestamp, timestampFloor } from "./clamp";

/** A day can be completed only when the lesson exists (a missing or broken file must not unlock the next day). */
function lessonExists(day: number, content: Pick<CardContent, "getLesson">): boolean {
  try {
    return content.getLesson(day) !== null;
  } catch (err) {
    console.error(`[complete] lesson for day ${day} failed to load:`, err);
    return false;
  }
}

/** `content` is a test seam: where lessons (do they exist?) and the words of the finished lessons come from (default: the content files). */
export async function handleCompleteLesson(body: unknown, { db, userId, now, content, checkpoints = { getCheckpoint } }: HandlerDeps & { content?: CardContent; checkpoints?: CheckpointContent }): Promise<HandlerResult<CompleteLessonResponse>> {
  const parsed = completeLessonRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };
  const { day, completedAt: clientCompletedAt } = parsed.data;
  const exists = lessonExists(day, content ?? repoContent);

  const response = await withTransactionRetry(db, async (tx): Promise<CompleteLessonResponse | null> => {
    // Lock order: profile, then this day's progress row, then streak. Attempts take the profile SHARE lock first too.
    const profile = await getProfile(tx, userId, { lock: "update" });
    // a checkpoint that has not been taken holds day A+1 back, so day A+1 cannot be completed (docs/plans/checkpoint-plan.md D1)
    const gate = await getCheckpointGate(tx, userId, profile, checkpoints);
    if (!exists || !isDayUnlocked(day, gate.playableDay)) return null;

    const tz = resolveTimeZone(profile.timezone);
    const today = localDate(now, tz);
    const clamped = clampTimestamp(clientCompletedAt, now, timestampFloor(now, profile.startDate, tz));
    const row = await lockProgress(tx, userId, day, clamped);

    // What the completion screen sums up after the FIRST completion of a day. `wordsLearned` is reconcileCards' own list of the finished lessons' words: the very
    // number getReviewSummary gives the home page ("คำที่เรียนแล้ว"), so the two can never disagree.
    const summarize = async (expected: readonly unknown[]): Promise<LessonSummary> => ({
      wordsLearned: expected.length,
      plan: lessonPlan({ startDate: profile.startDate, now, timeZone: tz, progress: await listProgress(tx, userId) }),
    });

    if (row.status === "done") {
      // already done: report the stored state, change nothing. No summary: it belongs to the first completion of the day only
      // (a second run through a finished lesson is a replay in spirit, and the client shows no summary block without it).
      return {
        progress: { day, status: "done", score: row.score, completedAt: row.completedAt!.toISOString() },
        streak: await getStreak(tx, userId, today),
        currentDay: profile.currentDay,
        pendingCheckpoint: gate.blocking,
      };
    }

    // started_at <= completed_at, always (the first attempt may carry a later clock than the completion)
    const completedAt = row.startedAt && row.startedAt > clamped ? row.startedAt : clamped;
    const score = await computeLessonScore(tx, userId, day, completedAt);
    const done = await finishProgress(tx, userId, day, completedAt, score);
    const streak = await touchStreak(tx, userId, localDate(completedAt, tz), today);
    const currentDay = await advanceCurrentDay(tx, userId, day);
    // the lesson's words become review cards in the same transaction (docs/plans/vocab-review-plan.md 2.1)
    const { expected } = await reconcileCards(tx, userId, now, tz, { completed: { day, completedAt }, content });
    // the day after this one may now be held back by a checkpoint: asked again with the new current day (a lesson file for it makes the answer A)
    const next = await getCheckpointGate(tx, userId, { currentDay }, checkpoints);
    return { progress: { day, status: "done", score: done.score, completedAt: done.completedAt!.toISOString() }, streak, currentDay, pendingCheckpoint: next.blocking, summary: await summarize(expected) };
  });

  if (!response) return { status: 409, body: { error: "locked_day" } };
  return { status: 200, body: response };
}
