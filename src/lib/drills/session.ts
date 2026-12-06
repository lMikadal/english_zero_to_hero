// The drill and retest of one weakness for one local date and round (docs/PROGRESS.md 3.1). The page builds it to show the
// items; POST /api/attempts builds it again to check that an answered item belongs to it. Both read only what happened BEFORE
// the local date began (lessons finished, answers, reviews), so the set does not move during the day whatever the learner
// does meanwhile, and an answer sent later from the offline queue is still checked against the set that was shown.
// Pure: data and content come in as arguments.
import { OFTEN_FORGOTTEN_LAPSES } from "@/lib/progress/config";
import { localMidnight, resolveTimeZone } from "@/lib/progress/dates";
import { sessionResults } from "@/lib/progress/drills";
import type { AttemptLike, SrsReviewLike } from "@/lib/progress/types";
import { oftenForgotten } from "@/lib/progress/vocab";
import { compareRates, groupStats, type Weakness } from "@/lib/progress/weakness";
import { planRound } from "./plan";
import { exerciseTypePool, skillPool, vocabDrillWords, vocabPool, type FinishedLesson } from "./pools";
import { drillSeed } from "./seed";
import type { DrillItem, DrillMode } from "./types";

export type DrillData = {
  userId: string;
  timeZone: string;
  doneDays: readonly { day: number; completedAt: Date }[];
  attempts: readonly (AttemptLike & { exerciseId: string })[];
  reviews: readonly SrsReviewLike[];
};

export type DrillContent = {
  /** The lesson of a day, or null (no file). May throw for a broken file: that lesson is then left out. */
  lesson(day: number): FinishedLesson["lesson"] | null;
  /** The English word of a vocab id, or null when it is not in the bank. */
  word(vocabId: string): string | null;
};

export type DrillSession =
  | { ok: true; drill: DrillItem[]; retest: DrillItem[] }
  /** `sound`: no drill library for sounds yet. `not_enough`: the content cannot fill a drill and a retest without repeats. */
  | { ok: false; reason: "sound" | "not_enough" };

/** Words whose cards lapsed (Again on a card in Review) at least 3 times before `cutoff`, worst first: oftenForgotten as of then. */
export function forgottenAsOf(reviews: readonly SrsReviewLike[], cutoff: Date): string[] {
  const lapses = new Map<string, { vocabId: string; direction: SrsReviewLike["direction"]; lapses: number }>();
  for (const r of reviews) {
    if (r.reviewedAt.getTime() >= cutoff.getTime() || r.rating !== 1) continue;
    const s = r.stateBefore;
    if (typeof s !== "object" || s === null || !("state" in s) || s.state !== 2) continue;
    const key = `${r.vocabId}\u0000${r.direction}`;
    const card = lapses.get(key) ?? { vocabId: r.vocabId, direction: r.direction, lapses: 0 };
    card.lapses += 1;
    lapses.set(key, card);
  }
  const cards = [...lapses.values()].map((c) => ({ ...c, stability: 0, state: 2 }));
  return oftenForgotten(cards).filter((w) => w.lapses >= OFTEN_FORGOTTEN_LAPSES).map((w) => w.vocabId);
}

function finishedLessons(data: DrillData, content: DrillContent, cutoff: Date): FinishedLesson[] {
  const out: FinishedLesson[] = [];
  for (const d of [...data.doneDays].sort((a, b) => a.day - b.day)) {
    if (d.completedAt.getTime() >= cutoff.getTime()) continue;
    try {
      const lesson = content.lesson(d.day);
      if (lesson) out.push({ day: d.day, lesson });
    } catch {
      // a broken lesson file only loses its exercises (content:validate reports it)
    }
  }
  return out;
}

function pool(data: DrillData, content: DrillContent, w: Weakness, cutoff: Date, seed: string): DrillItem[] {
  const lessons = finishedLessons(data, content, cutoff);
  const before = data.attempts.filter((a) => a.createdAt.getTime() < cutoff.getTime());
  switch (w.angle) {
    case "phoneme":
      return [];
    case "exerciseType":
      return exerciseTypePool(w.key, lessons, before, seed);
    case "skill":
      return skillPool(w.key, lessons, seed);
    case "vocab": {
      const taughtDay = new Map<string, number>();
      for (const l of lessons) for (const id of l.lesson.vocab) if (!taughtDay.has(id) && content.word(id) !== null) taughtDay.set(id, l.day);
      const weakVocab = groupStats(before, cutoff).filter((s) => s.angle === "vocab" && s.weak).sort(compareRates).map((s) => s.key.slice("vocab:".length));
      const ids = vocabDrillWords({ target: w.key.slice("vocab:".length), taughtDay, weakVocab, forgotten: forgottenAsOf(data.reviews, cutoff) });
      return vocabPool(ids.map((id) => ({ id, word: content.word(id) ?? id, day: taughtDay.get(id)! })), seed);
    }
  }
}

/** The drill and retest of weakness `w` on local date `date` (YYYY-MM-DD, the learner's zone), round `round` (0 first). */
export function buildDrillSession(data: DrillData, content: DrillContent, w: Weakness, date: string, round: number): DrillSession {
  if (w.angle === "phoneme") return { ok: false, reason: "sound" };
  const cutoff = localMidnight(date, resolveTimeZone(data.timeZone));
  const plan = planRound(pool(data, content, w, cutoff, drillSeed(data.userId, w, date)), round);
  return plan ? { ok: true, ...plan } : { ok: false, reason: "not_enough" };
}

/** The item `exerciseId` of the session's drill or retest, or null when it is not part of that set. */
export function findSessionItem(session: Extract<DrillSession, { ok: true }>, mode: DrillMode, exerciseId: string): DrillItem | null {
  return (mode === "drill" ? session.drill : session.retest).find((i) => i.id === exerciseId) ?? null;
}

/** Today's round: the number of retest sessions of this weakness already made on `today` (the learner's calendar). */
export function retestRound(attempts: readonly AttemptLike[], w: Weakness, timeZone: string, today: string): number {
  return sessionResults(attempts, w, timeZone).filter((s) => s.localDate === today).length;
}
