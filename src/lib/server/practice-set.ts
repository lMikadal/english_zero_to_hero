// Server side of the practice sets (เลือกฝึกเอง, docs/plans/replay-plan.md section 9): the /practice card's numbers, the set
// page's set, and the end of a set (POST /api/practice/complete, kind "set"). All three build the set the same way, from the
// lessons finished before the set's local date began (src/lib/practice/set.ts). Like every practice-* file it reads progress
// and writes nothing of progress / profiles / attempts; the only writes are the streak (activity_days + streaks).
import { hasSessionActivity, listDoneDays, sessionFirstAttempts } from "@/db/queries/practice";
import { getProfile, getStreak, touchStreak } from "@/db/queries/progress";
import { withTransactionRetry } from "@/db/queries/tx";
import type { DbOrTx } from "@/db/types";
import type { CompletePracticeRequest, CompletePracticeResponse, ReplaySkill } from "@/lib/attempts/contract";
import { getLesson } from "@/lib/content/repo";
import type { Lesson } from "@/lib/content/schema";
import { PRACTICE_SET_MIN, buildPracticeSet, lessonsFinishedBefore, setCandidateCounts, type PracticeSetOverview, type SetItem } from "@/lib/practice/set";
import { isValidDate, localDate, localMidnight, resolveTimeZone } from "@/lib/progress/dates";
import { lessonScore } from "@/lib/progress/lesson-score";
import type { HandlerDeps, HandlerResult } from "./attempts-handler";
import { clampTimestamp, timestampFloor } from "./clamp";

/** Where lessons come from: the content files by default (tests pass their own). */
export type PracticeSetContent = { getLesson(day: number): Lesson | null };
const repoContent: PracticeSetContent = { getLesson };

/** The lessons a set of local date `date` draws from: done days finished before that date began. */
async function setLessons(db: DbOrTx, userId: string, date: string, timeZone: string, content: PracticeSetContent) {
  const cutoff = localMidnight(date, timeZone);
  const done = await listDoneDays(db, userId);
  return { done, cutoff, lessons: lessonsFinishedBefore(done, cutoff, (d) => content.getLesson(d)) };
}

/** The /practice card: how many exercises each skill's set can draw from today, and whether today's lessons wait for tomorrow. */
export async function getPracticeSetOverview(db: DbOrTx, userId: string, now: Date, content = repoContent): Promise<PracticeSetOverview> {
  const tz = resolveTimeZone((await getProfile(db, userId)).timezone);
  const { done, cutoff, lessons } = await setLessons(db, userId, localDate(now, tz), tz, content);
  return { counts: setCandidateCounts(lessons), laterToday: done.some((d) => d.completedAt.getTime() >= cutoff.getTime()) };
}

/** The set page: today's n-th set of `skill` (possibly fewer than PRACTICE_SET_MIN items: the page says so), with its lessons. */
export async function loadPracticeSet(db: DbOrTx, userId: string, skill: ReplaySkill, n: number, now: Date, content = repoContent): Promise<{ date: string; items: SetItem[]; lessons: { day: number; lesson: Lesson }[] }> {
  const tz = resolveTimeZone((await getProfile(db, userId)).timezone);
  const date = localDate(now, tz);
  const { lessons } = await setLessons(db, userId, date, tz, content);
  return { date, items: buildPracticeSet(lessons, skill, date, n), lessons };
}

type SetRequest = Extract<CompletePracticeRequest, { kind: "set" }>;

/**
 * The end of a practice set. 409 `not_replayable` when the date is not a real date or lies after the learner's today, or
 * when the set of (date, skill, n) has fewer than PRACTICE_SET_MIN items. The score is lessonScore() of this session's first
 * graded practice attempts at the set's exercises (whatever their day). The set's date counts for the streak once the
 * session has a stored practice attempt at one of them (U3: finishing a set counts; any attempt_no, a self-rated answer
 * too); the date used is the clamped completedAt, never earlier than the set's own date. Asking again gives the same answer.
 */
export async function completePracticeSet(req: SetRequest, { db, userId, now, content = repoContent }: HandlerDeps & { content?: PracticeSetContent }): Promise<HandlerResult<CompletePracticeResponse>> {
  const { skill, date, n, sessionId, completedAt } = req;
  const response = await withTransactionRetry(db, async (tx): Promise<CompletePracticeResponse | null> => {
    // Lock order as the replay: profile (not locked), progress (not locked), then streaks (locked by touchStreak).
    const profile = await getProfile(tx, userId);
    const tz = resolveTimeZone(profile.timezone);
    const today = localDate(now, tz);
    if (!isValidDate(date) || date > today) return null;
    const { lessons } = await setLessons(tx, userId, date, tz, content);
    const items = buildPracticeSet(lessons, skill, date, n);
    if (items.length < PRACTICE_SET_MIN) return null;
    const ids = items.map((i) => i.exercise.id);

    const rows = await sessionFirstAttempts(tx, userId, null, sessionId, ids);
    const score = lessonScore(rows);
    const graded = new Set(rows.map((r) => r.exerciseId)).size;
    const counted = await hasSessionActivity(tx, userId, null, sessionId, ids);
    let streak;
    if (counted) {
      const clamped = clampTimestamp(completedAt, now, timestampFloor(now, profile.startDate, tz));
      const start = localMidnight(date, tz);
      const at = clamped < start ? start : clamped; // a set can be completed late from the queue, never before its own date
      streak = await touchStreak(tx, userId, localDate(at, tz), today, "practice");
    } else {
      streak = await getStreak(tx, userId, today);
    }
    return { session: { sessionId, day: null, skill, score, graded }, lessonScore: null, streak, countedForStreak: counted };
  });
  if (!response) return { status: 409, body: { error: "not_replayable" } };
  return { status: 200, body: response };
}
