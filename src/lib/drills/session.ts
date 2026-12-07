// The drill and retest of one weakness for one local date and round (docs/PROGRESS.md 3.1). The page builds it to show the
// items; POST /api/attempts builds it again to check that an answered item belongs to it. Both read only what happened BEFORE
// the local date began (lessons finished, answers, reviews), so the set does not move during the day whatever the learner
// does meanwhile, and an answer sent later from the offline queue is still checked against the set that was shown.
// Pure: data and content come in as arguments.
import { OFTEN_FORGOTTEN_LAPSES, RETEST_ITEMS } from "@/lib/progress/config";
import { localDate, localMidnight, resolveTimeZone } from "@/lib/progress/dates";
import { evaluateWeakness, matchesWeakness, weakPoints } from "@/lib/progress/drills";
import type { AttemptLike, SrsReviewLike } from "@/lib/progress/types";
import { oftenForgotten } from "@/lib/progress/vocab";
import { compareRates, groupStats, type Weakness } from "@/lib/progress/weakness";
import { planRound } from "./plan";
import { exerciseTypePool, phonemeDrillDay, phonemePool, skillPool, vocabDrillWords, vocabPool, type FinishedLesson } from "./pools";
import type { PhonemeDrill } from "@/lib/content/schema";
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
  /** The sound drill file of a phoneme code (content/drills/phoneme-<code>.json), or null. May throw for a broken file: no drill then. */
  phonemeDrill?(code: string): PhonemeDrill | null;
};

export type DrillSession =
  | { ok: true; drill: DrillItem[]; retest: DrillItem[] }
  /**
   * `sound`: the sound has no drill file. `unavailable`: its file exists but cannot be loaded now (pages show it as `sound`;
   * POST /api/attempts answers 503 so queued answers are retried, not rejected). `not_enough`: the content cannot fill a
   * drill and a retest without repeats.
   */
  | { ok: false; reason: "sound" | "unavailable" | "not_enough" };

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
    case "phoneme": {
      const drill = phonemeDrillOf(content, w);
      const day = phonemeDrillDay(w.key.slice("phoneme:".length), lessons);
      return drill && day !== null ? phonemePool(drill, day, seed) : [];
    }
    case "exerciseType":
      return exerciseTypePool(w.key, lessons, before, seed);
    case "skill":
      return skillPool(w.key, lessons, seed);
    case "vocab": {
      const taughtDay = new Map<string, number>();
      for (const l of lessons) for (const id of l.lesson.vocab) if (!taughtDay.has(id) && content.word(id) !== null) taughtDay.set(id, l.day);
      const weakVocab = groupStats(before, cutoff).filter((s) => s.angle === "vocab" && s.weak).sort(compareRates).map((s) => s.key.slice("vocab:".length));
      const ids = vocabDrillWords({ target: w.key.slice("vocab:".length), taughtDay, weakVocab, forgotten: forgottenAsOf(data.reviews, cutoff), word: (id) => content.word(id) });
      return vocabPool(ids.map((id) => ({ id, word: content.word(id) ?? id, day: taughtDay.get(id)! })), seed);
    }
  }
}

/** The drill file of a sound weakness: none (no file, or not a sound), loaded, or present but failing to load. */
export type PhonemeDrillLoad = { kind: "none" } | { kind: "ok"; drill: PhonemeDrill } | { kind: "error"; error: unknown };
export function loadPhonemeDrillOf(content: DrillContent, w: Weakness): PhonemeDrillLoad {
  if (w.angle !== "phoneme") return { kind: "none" };
  try {
    const drill = content.phonemeDrill?.(w.key.slice("phoneme:".length)) ?? null;
    return drill ? { kind: "ok", drill } : { kind: "none" };
  } catch (error) {
    return { kind: "error", error };
  }
}
/** The drill file of a sound weakness, or null (no file, a broken one, or not a sound): what the pages need. */
export function phonemeDrillOf(content: DrillContent, w: Weakness): PhonemeDrill | null {
  const load = loadPhonemeDrillOf(content, w);
  return load.kind === "ok" ? load.drill : null;
}

/** The drill and retest of weakness `w` on local date `date` (YYYY-MM-DD, the learner's zone), round `round` (0 first). */
export function buildDrillSession(data: DrillData, content: DrillContent, w: Weakness, date: string, round: number): DrillSession {
  if (w.angle === "phoneme") {
    const load = loadPhonemeDrillOf(content, w);
    if (load.kind !== "ok") return { ok: false, reason: load.kind === "none" ? "sound" : "unavailable" };
  }
  const cutoff = localMidnight(date, resolveTimeZone(data.timeZone));
  const plan = planRound(pool(data, content, w, cutoff, drillSeed(data.userId, w, date)), round);
  return plan ? { ok: true, ...plan } : { ok: false, reason: "not_enough" };
}

/** The item `exerciseId` of the session's drill or retest, or null when it is not part of that set. */
export function findSessionItem(session: Extract<DrillSession, { ok: true }>, mode: DrillMode, exerciseId: string): DrillItem | null {
  return (mode === "drill" ? session.drill : session.retest).find((i) => i.id === exerciseId) ?? null;
}

type DrillRow = AttemptLike & { exerciseId: string };

/** Sessions (by id) of `mode` answers to weakness `w` made on local date `date`: the distinct exercises of each, with their score. */
function sessionsOn(attempts: readonly DrillRow[], w: Weakness, mode: DrillMode, tz: string, date: string) {
  const out = new Map<string, { last: number; answered: Map<string, number | null> }>();
  for (const a of attempts) {
    if (a.source !== mode || a.sessionId === null || !matchesWeakness(a, w) || localDate(a.createdAt, tz) !== date) continue;
    const s = out.get(a.sessionId) ?? { last: -Infinity, answered: new Map<string, number | null>() };
    s.last = Math.max(s.last, a.createdAt.getTime());
    if (!s.answered.has(a.exerciseId)) s.answered.set(a.exerciseId, a.score);
    out.set(a.sessionId, s);
  }
  return out;
}

/**
 * Today's round: the number of retest sessions of this weakness made on `today` (the learner's calendar) that reached all
 * RETEST_ITEMS answers. A retest left midway (reload, closed tab) does not count: it is resumed (unfinishedSession), so it
 * never uses up a round.
 */
export function retestRound(attempts: readonly DrillRow[], w: Weakness, timeZone: string, today: string): number {
  let n = 0;
  for (const s of sessionsOn(attempts, w, "retest", resolveTimeZone(timeZone), today).values()) if (s.answered.size >= RETEST_ITEMS) n += 1;
  return n;
}

export type SessionProgress = { sessionId: string; answered: { exerciseId: string; score: number | null }[] };

/**
 * The latest session of `mode` on `date` whose answers all belong to `items` (today's set of this round) and that does not
 * cover all of them yet: the page resumes it (same session id, only the remaining items) instead of starting the set again.
 */
export function unfinishedSession(attempts: readonly DrillRow[], w: Weakness, mode: DrillMode, items: readonly DrillItem[], timeZone: string, date: string): SessionProgress | null {
  const ids = new Set(items.map((i) => i.id));
  let best: { sessionId: string; last: number; answered: Map<string, number | null> } | null = null;
  for (const [sessionId, s] of sessionsOn(attempts, w, mode, resolveTimeZone(timeZone), date)) {
    if (s.answered.size >= items.length || ![...s.answered.keys()].every((id) => ids.has(id))) continue;
    if (!best || s.last > best.last) best = { sessionId, ...s };
  }
  if (!best) return null;
  // in the set's order, so the end screen lists them as they were asked
  const order = items.map((i) => i.id);
  const answered = [...best.answered].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([exerciseId, score]) => ({ exerciseId, score }));
  return { sessionId: best.sessionId, answered };
}

/**
 * Whether drills of `w` may be answered on local date `date`, and in which round. Open = weak when that day began (in
 * weakPoints() as of local midnight, or its drill cycle was open then): the set is built from that moment, so a point found
 * only today gets its set tomorrow. Closed for good once fixed (evaluated at `now`, so the second pass closes it at once).
 * The page and POST /api/attempts both ask this, so the server never stores an answer the page would not offer.
 */
export type DrillGate = { open: true; round: number } | { open: false; reason: "fixed" | "not_weak" };
export function drillGate(data: DrillData, w: Weakness, date: string, now: Date): DrillGate {
  const tz = resolveTimeZone(data.timeZone);
  if (evaluateWeakness(data.attempts, w, now, tz).status === "fixed") return { open: false, reason: "fixed" };
  const cutoff = localMidnight(date, tz);
  const before = data.attempts.filter((a) => a.createdAt.getTime() < cutoff.getTime());
  const listed = weakPoints(before, cutoff, tz).some((p) => p.angle === w.angle && p.key === w.key);
  const ev = evaluateWeakness(before, w, cutoff, tz);
  const cycleOpen = (ev.status === "in_progress" || ev.status === "awaiting_retest") && !ev.recovered;
  if (!listed && !cycleOpen) return { open: false, reason: "not_weak" };
  return { open: true, round: retestRound(data.attempts, w, tz, date) };
}
