// The numbers of the progress page (/progress), from the raw rows. Nothing is computed here that the formulas of this
// folder already compute: this only feeds them (docs/PROGRESS.md sections 2-5) and shapes the answer for the page.
import { estimateCefr, type CefrEstimate, type EstimatedLevel } from "./cefr";
import { CEFR_REQUIREMENTS, COURSE_DAYS } from "./config";
import { localDate, resolveTimeZone } from "./dates";
import { weakPoints, type WeakPoint } from "./drills";
import { estimatePace, type PaceStatus } from "./pace";
import { displayedStreak } from "./streak";
import type { AttemptLike, CheckpointResultLike, ProgressLike, SrsCardLike, SrsReviewLike, VocabBankItem } from "./types";
import { countByStatus, OUTSIDE_OXFORD } from "./vocab";
import { ANGLES, compareRates } from "./weakness";

/** At most this many weak points on the page (the worst ones over all four angles). */
export const PAGE_WEAK_POINTS = 5;

/** The Oxford levels in the order the page lists them; the words outside the Oxford lists come last. */
const LEVEL_ORDER = ["A1", "A2", "B1", "B2", "C1", OUTSIDE_OXFORD];

export type OverviewInput = {
  now: Date;
  /** profiles.start_date, "YYYY-MM-DD" */
  startDate: string;
  timeZone: string | null;
  progress: readonly ProgressLike[];
  cards: readonly SrsCardLike[];
  reviews: readonly SrsReviewLike[];
  /** The bank entry of a vocab id (its Oxford list and level), or null when the id is not in the bank. */
  vocab(id: string): VocabBankItem | null;
  checkpoints: readonly CheckpointResultLike[];
  streak: { current: number; longest: number; lastActiveDate: string | null } | null;
  attempts: readonly AttemptLike[];
};

export type NextLevel = { level: EstimatedLevel; checkpointDay: number; minKnownWords: number };

export type ProgressOverview = {
  cefr: { level: CefrEstimate["level"]; next: NextLevel | null; percentToNext: number | null };
  /** known = "รู้จริง" (section 2); learned = words with at least one card. Only levels with a learned word are listed. */
  words: { known: number; learned: number; byLevel: { level: string; known: number; learned: number }[] };
  /** null when the start date is not a date (estimatePace refuses it): the page leaves the plan out. */
  plan: {
    done: number;
    total: number;
    status: PaceStatus;
    daysBehind: number;
    /** "YYYY-MM-DD", or null when it cannot be projected (no lesson finished in the last 14 days) */
    projectedFinish: string | null;
    courseComplete: boolean;
  } | null;
  streak: { current: number; longest: number };
  weakPoints: WeakPoint[];
};

/** The `max` worst weak points over all angles: highest error rate first, ties by angle order, then key. */
export function topWeakPoints(points: readonly WeakPoint[], max = PAGE_WEAK_POINTS): WeakPoint[] {
  return [...points]
    .sort((a, b) => compareRates({ errorRate: a.errorRate, key: "" }, { errorRate: b.errorRate, key: "" }) || ANGLES.indexOf(a.angle) - ANGLES.indexOf(b.angle) || compareRates(a, b))
    .slice(0, max);
}

export function buildProgressOverview(input: OverviewInput): ProgressOverview {
  const timeZone = resolveTimeZone(input.timeZone);
  const today = localDate(input.now, timeZone);

  // Only words that have a card can be anything but "not started", so the bank is the carded words found in content/.
  const bank: VocabBankItem[] = [];
  for (const id of new Set(input.cards.map((c) => c.vocabId))) {
    const item = input.vocab(id);
    if (item) bank.push(item);
  }
  const counts = countByStatus(bank, input.cards, input.reviews);
  const learnedOf = (c: (typeof counts)["total"]) => c.learning + c.remembered + c.known;
  const byLevel = Object.entries(counts.byLevel)
    .map(([level, c]) => ({ level, known: c.known, learned: learnedOf(c) }))
    .filter((l) => l.learned > 0)
    .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level) || (a.level < b.level ? -1 : 1));

  const estimate = estimateCefr(counts.total.known, input.progress, input.checkpoints);
  const next = estimate.next === null ? null : CEFR_REQUIREMENTS.find((r) => r.level === estimate.next) ?? null;

  let plan: ProgressOverview["plan"] = null;
  try {
    const pace = estimatePace({ startDate: input.startDate, now: input.now, timeZone, progress: input.progress });
    plan = {
      done: pace.reachedDay,
      total: COURSE_DAYS,
      status: pace.status,
      daysBehind: pace.daysBehind,
      projectedFinish: pace.projectedFinish.kind === "date" ? pace.projectedFinish.date : null,
      courseComplete: pace.reachedDay >= COURSE_DAYS,
    };
  } catch (e) {
    console.error("Cannot compute the plan (start date):", e);
  }

  return {
    cefr: {
      level: estimate.level,
      next: next && { level: next.level, checkpointDay: next.checkpointDay, minKnownWords: next.minKnownWords },
      percentToNext: estimate.percentToNext,
    },
    words: { known: counts.total.known, learned: learnedOf(counts.total), byLevel },
    plan,
    streak: displayedStreak(input.streak, today),
    weakPoints: topWeakPoints(weakPoints(input.attempts, input.now, timeZone)),
  };
}
