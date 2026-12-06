// docs/PROGRESS.md section 5.1: the history charts of /progress. Every series reuses a number the app already has: active
// days (the streak's activity_days), the stored lesson score (progress.score = lessonScore at completion), the attempts that
// weakness detection counts, and the cards behind "เรียนแล้ว". Weeks run Monday to Sunday in the learner's time zone.
import { SKILLS } from "@/lib/content/schema";
import { ACTIVITY_GRID_WEEKS, DAY_MS, HISTORY_WEEKS, MIN_ATTEMPTS, WEAKNESS_WINDOW_DAYS } from "./config";
import { addDays, localDate, resolveTimeZone } from "./dates";
import { normalizeScore } from "./score";
import type { AttemptLike, ProgressLike } from "./types";
import { detectionAttempts, gradedScore } from "./weakness";

/** The Monday of the week of a calendar date (YYYY-MM-DD). Pure calendar maths: no zone is involved. */
export function weekStartOf(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7));
}

/** The Mondays of the last `n` weeks, oldest first; the last one is the week of `today`. */
export function historyWeekStarts(today: string, n: number): string[] {
  const current = weekStartOf(today);
  return Array.from({ length: n }, (_, i) => addDays(current, -7 * (n - 1 - i)));
}

export type ActivityDay = { date: string; active: boolean; future: boolean };
export type ActivityGrid = {
  /** the learner's local date */
  today: string;
  weeks: { start: string; days: ActivityDay[] }[];
  /** active days in the grid, today included */
  activeDays: number;
  /** days of the grid up to and including today (49..56) */
  elapsedDays: number;
};

/** The first date of the active-day grid: the bound of the activity_days query. */
export const activityRangeStart = (today: string): string => historyWeekStarts(today, ACTIVITY_GRID_WEEKS)[0];

/** `activeDates` are activity_days dates (the streak's own rule); dates outside the grid or after today are ignored. */
export function activityGrid(activeDates: readonly string[], today: string): ActivityGrid {
  const active = new Set(activeDates);
  let activeDays = 0;
  let elapsedDays = 0;
  const weeks = historyWeekStarts(today, ACTIVITY_GRID_WEEKS).map((start) => ({
    start,
    days: Array.from({ length: 7 }, (_, i): ActivityDay => {
      const date = addDays(start, i);
      const future = date > today;
      const on = !future && active.has(date);
      if (!future) elapsedDays += 1;
      if (on) activeDays += 1;
      return { date, active: on, future };
    }),
  }));
  return { today, weeks, activeDays, elapsedDays };
}

export type WeeklyScore = {
  weekStart: string;
  /** mean of the lesson scores (0..1) of the lessons finished that week; null when none has a score (a gap, not a zero) */
  average: number | null;
  /** lessons with a score finished that week */
  lessons: number;
};

/**
 * Average lesson score per local week over the last 12 weeks. A lesson's score is the stored `progress.score`: the
 * `lessonScore` of its first attempts, written when the lesson was finished (the number the completion screen shows).
 * Lessons without a score (nothing graded) are left out.
 */
export function weeklyLessonScores(progress: readonly ProgressLike[], now: Date, timeZone: string): WeeklyScore[] {
  const tz = resolveTimeZone(timeZone);
  const today = localDate(now, tz);
  const sums = new Map<string, { sum: number; n: number }>();
  for (const p of progress) {
    const score = normalizeScore(p.score);
    if (p.status !== "done" || p.completedAt === null || score === null) continue;
    const date = localDate(p.completedAt, tz);
    if (date > today) continue;
    const week = weekStartOf(date);
    const s = sums.get(week) ?? { sum: 0, n: 0 };
    s.sum += score;
    s.n += 1;
    sums.set(week, s);
  }
  return historyWeekStarts(today, HISTORY_WEEKS).map((weekStart) => {
    const s = sums.get(weekStart);
    return { weekStart, average: s ? s.sum / s.n : null, lessons: s?.n ?? 0 };
  });
}

/** The five skills of the course (attempts tagged `vocabulary` are not one of them). */
export type Skill = (typeof SKILLS)[number];

export type SkillWindow = {
  /** graded first tries from lessons and checkpoints in the window */
  graded: number;
  /** mean score 0..1 (partial credit), or null below MIN_ATTEMPTS graded items ("ข้อมูลไม่พอ") */
  share: number | null;
};
export type SkillComparison = { skill: Skill; current: SkillWindow; previous: SkillWindow };

function skillWindow(rows: readonly AttemptLike[], skill: Skill): SkillWindow {
  let graded = 0;
  let sum = 0;
  for (const a of rows) {
    if (a.skill !== skill) continue;
    graded += 1;
    sum += gradedScore(a) ?? 0;
  }
  return { graded, share: graded >= MIN_ATTEMPTS ? sum / graded : null };
}

/**
 * Per skill (the five skills of the course), the share of correct answers in the last 14 days [now - 14d, now] and in the
 * 14 days before [now - 28d, now - 14d). The attempts are the ones weakness detection counts (`detectionAttempts`), not
 * time-weighted.
 */
export function skillComparison(attempts: readonly AttemptLike[], now: Date): SkillComparison[] {
  const split = now.getTime() - WEAKNESS_WINDOW_DAYS * DAY_MS;
  const current = detectionAttempts(attempts, now);
  const previous = detectionAttempts(attempts, new Date(split)).filter((a) => a.createdAt.getTime() < split);
  return SKILLS.map((skill) => ({ skill, current: skillWindow(current, skill), previous: skillWindow(previous, skill) }));
}

export type CardCreated = { vocabId: string; createdAt: Date };
export type CumulativeWords = {
  /** words with a card by the end of each week (by today for the current week) */
  weeks: { weekStart: string; total: number }[];
  /** words whose first card came before the first week */
  before: number;
  /** every word with a card: the "เรียนแล้ว" number of the words card */
  total: number;
};

/**
 * Words that have a card, counted once each at the local date of their first card's `created_at`. `isWord` keeps only ids
 * found in content/, as the words card does, so the last point equals "เรียนแล้ว".
 */
export function cumulativeWords(cards: readonly CardCreated[], isWord: (vocabId: string) => boolean, now: Date, timeZone: string): CumulativeWords {
  const tz = resolveTimeZone(timeZone);
  const today = localDate(now, tz);
  const first = new Map<string, number>();
  for (const c of cards) {
    const t = c.createdAt.getTime();
    const cur = first.get(c.vocabId);
    if (cur === undefined || t < cur) first.set(c.vocabId, t);
  }
  const dates: string[] = [];
  for (const [id, t] of first) if (isWord(id)) dates.push(localDate(new Date(t), tz));
  const starts = historyWeekStarts(today, HISTORY_WEEKS);
  const upTo = (last: string) => dates.filter((d) => d <= last).length;
  return {
    weeks: starts.map((weekStart) => {
      const sunday = addDays(weekStart, 6);
      return { weekStart, total: upTo(sunday < today ? sunday : today) };
    }),
    before: dates.filter((d) => d < starts[0]).length,
    total: dates.length,
  };
}

export type ProgressHistory = {
  activity: ActivityGrid;
  lessonScores: WeeklyScore[];
  skills: SkillComparison[];
  words: CumulativeWords;
};

export type HistoryInput = {
  now: Date;
  timeZone: string | null;
  /** activity_days dates from `activityRangeStart(today)` on (older ones are ignored anyway) */
  activeDates: readonly string[];
  progress: readonly ProgressLike[];
  attempts: readonly AttemptLike[];
  cards: readonly CardCreated[];
  isWord(vocabId: string): boolean;
};

export function buildProgressHistory(input: HistoryInput): ProgressHistory {
  const tz = resolveTimeZone(input.timeZone);
  const today = localDate(input.now, tz);
  return {
    activity: activityGrid(input.activeDates, today),
    lessonScores: weeklyLessonScores(input.progress, input.now, tz),
    skills: skillComparison(input.attempts, input.now),
    words: cumulativeWords(input.cards, input.isWord, input.now, tz),
  };
}
