// Server side of the weakness drills: the drill or retest set of a weakness for a date and round, built from the learner's
// data and the content files. The drill pages and POST /api/attempts build it the same way (src/lib/drills/session.ts).
import { loadDrillData } from "@/db/queries/drills";
import { listAgainReviews } from "@/db/queries/srs";
import { repoProgressContent } from "@/db/queries/progress-page";
import { getProfile } from "@/db/queries/progress";
import type { DbOrTx } from "@/db/types";
import type { DrillMeta } from "@/lib/attempts/contract";
import { getLesson, getPhonemeDrill, getVocabEntry } from "@/lib/content/repo";
import type { Lesson, PhonemeDrill, VocabItem } from "@/lib/content/schema";
import { weakPointEntries, type Availability, type FixedEntry, type LabelledEntry, type LabelledFixed, type WeakPointEntry } from "@/lib/drills/overview";
import { buildDrillSession, drillGate, phonemeDrillOf, unfinishedSession, type DrillContent, type DrillData, type DrillSession, type SessionProgress } from "@/lib/drills/session";
import type { DrillItem, DrillMode } from "@/lib/drills/types";
import { MAX_DRILL_ROUND } from "@/lib/progress/config";
import { localDate, resolveTimeZone } from "@/lib/progress/dates";
import { evaluateWeakness, weakPoints } from "@/lib/progress/drills";
import { weakPointLabel, type WeakPointLabel, type WeakPointLookups } from "@/lib/progress/labels";
import { weaknessTag, type Angle, type Weakness } from "@/lib/progress/weakness";
import { rethrowIfSignedOut } from "./signed-out";

/** Where lessons, words and sound drill files come from: the content files by default (the attempts handler passes its own seam). */
export type DrillSessionContent = {
  getLesson(day: number): Lesson | null;
  getVocab?(vocabId: string): Pick<VocabItem, "word"> | null;
  /** The sound drill file of a phoneme code, or null. Default: content/drills/. */
  getPhonemeDrill?(code: string): PhonemeDrill | null;
};
export const repoDrillContent: DrillSessionContent = { getLesson: (d) => getLesson(d), getVocab: (id) => getVocabEntry(id), getPhonemeDrill: (code) => getPhonemeDrill(code) };

/** The content seam as the pure builder reads it. Each lesson is read once per call of this function (one request). */
export function drillContent(content: DrillSessionContent): DrillContent {
  const read = content.getVocab ?? getVocabEntry;
  const readDrill = content.getPhonemeDrill ?? getPhonemeDrill;
  const lessons = new Map<number, Lesson | null>();
  const drills = new Map<string, { drill: PhonemeDrill | null } | { error: unknown }>();
  return {
    phonemeDrill: (code) => {
      // read once per request, a failure too (the repo keeps a failure for a short time across requests)
      if (!drills.has(code)) {
        try {
          drills.set(code, { drill: readDrill(code) });
        } catch (error) {
          rethrowIfSignedOut(error);
          drills.set(code, { error });
        }
      }
      const r = drills.get(code)!;
      if ("error" in r) throw r.error;
      return r.drill;
    },
    lesson: (day) => {
      if (!lessons.has(day)) lessons.set(day, content.getLesson(day)); // a throw is not cached: the builder skips that lesson
      return lessons.get(day)!;
    },
    word: (id) => {
      try {
        return read(id)?.word ?? null;
      } catch (e) {
        rethrowIfSignedOut(e);
        return null; // a bank that fails to load = no word
      }
    },
  };
}

/** The learner's drill data; the vocabulary lapses only when a vocab set may be built (`withReviews`). */
export async function loadLearnerDrillData(db: DbOrTx, userId: string, now: Date, withReviews: boolean): Promise<DrillData> {
  const profile = await getProfile(db, userId);
  return loadDrillData(db, userId, profile.timezone, withReviews ? { reviewsBefore: now } : {});
}

/** The drill and retest of `w` for the learner on local date `date`, round `round`. */
export async function loadDrillSession(db: DbOrTx, userId: string, w: Weakness, date: string, round: number, content: DrillSessionContent = repoDrillContent): Promise<DrillSession> {
  return buildDrillSession(await loadLearnerDrillData(db, userId, new Date(), w.angle === "vocab"), drillContent(content), w, date, round);
}

// --- pages ------------------------------------------------------------------------------------------------------------

/** How a weak point is named on screen: the words and sounds of the content files by default. */
export function repoLabelLookups(): WeakPointLookups {
  const c = repoProgressContent();
  return { word: (id) => c.vocab(id)?.word ?? null, ipa: (code) => c.phonemeIpa(code) };
}

export type WeakPointsPage = { today: string; points: LabelledEntry[]; fixed: LabelledFixed[] };

/** Whether today's round of `w` can be played: open today (drillGate) and the content fills it. */
function availability(data: DrillData, c: DrillContent, w: Weakness, today: string, now: Date): Availability {
  if (w.angle === "phoneme" && !phonemeDrillOf(c, w)) return "sound";
  const gate = drillGate(data, w, today, now);
  if (!gate.open) return gate.reason === "not_weak" ? "new_today" : "not_enough";
  return gate.round <= MAX_DRILL_ROUND && buildDrillSession(data, c, w, today, gate.round).ok ? "ok" : "not_enough";
}

function labelled(r: { today: string; points: WeakPointEntry[]; fixed: FixedEntry[] }, lookups: WeakPointLookups): WeakPointsPage {
  return {
    today: r.today,
    points: r.points.map((p) => ({ ...p, label: weakPointLabel(p, lookups) })),
    fixed: r.fixed.map((f) => ({ ...f, label: weakPointLabel(f, lookups) })),
  };
}

/**
 * The weak-points list (/weak-points): every point with its status, scores and next step. A set is built only to know
 * whether today's round can be played (one per listed point that is open today; content read once).
 */
export async function getWeakPointsPage(
  db: DbOrTx, userId: string, now: Date, content: DrillSessionContent = repoDrillContent, lookups: WeakPointLookups = repoLabelLookups(),
): Promise<WeakPointsPage> {
  const profile = await getProfile(db, userId);
  const tz = resolveTimeZone(profile.timezone);
  const base = await loadDrillData(db, userId, profile.timezone);
  // the lapses are read only when a vocab point may need a set
  const vocab = weakPoints(base.attempts, now, tz).some((p) => p.angle === "vocab");
  const data: DrillData = vocab ? { ...base, reviews: await listAgainReviews(db, userId, now) } : base;
  const today = localDate(now, tz);
  const c = drillContent(content);
  return labelled(weakPointEntries({ attempts: data.attempts, now, timeZone: tz, available: (w) => availability(data, c, w, today, now) }), lookups);
}

/**
 * The /practice card: the points, their status and today's recommendation. No set is built and no review read (the card has
 * no start buttons; the list page says what can be played). A sound without a drill file still says so.
 */
export async function getWeakPointsSummary(
  db: DbOrTx, userId: string, now: Date, lookups: WeakPointLookups = repoLabelLookups(), content: DrillSessionContent = repoDrillContent,
): Promise<WeakPointsPage> {
  const profile = await getProfile(db, userId);
  const data = await loadDrillData(db, userId, profile.timezone);
  const c = drillContent(content);
  return labelled(weakPointEntries({ attempts: data.attempts, now, timeZone: profile.timezone, available: (w) => (w.angle === "phoneme" && !phonemeDrillOf(c, w) ? "sound" : "ok") }), lookups);
}

export type DrillPageData =
  | {
      kind: "ready";
      mode: DrillMode;
      tag: string;
      label: WeakPointLabel;
      angle: Angle;
      items: DrillItem[];
      /** Every word the items need in the player's lookup. */
      vocabIds: string[];
      meta: DrillMeta;
      /** The error rate in lessons now (the "before practice" number). */
      before: number;
      /** Scores of the earlier retests of this weakness, oldest first. */
      earlier: number[];
      /** Local date of the last passed retest of the current cycle, or null. */
      priorPassOn: string | null;
      /** A session of this set started today and left midway: resumed with its id, its stored answers not asked again. */
      resume: SessionProgress | null;
      /** A sound drill: the file's tip (how to make the sound), shown before the drill. Null for the other angles. */
      explainTh: string | null;
    }
  /**
   * Nothing to start: `sound` (the sound has no drill file), `not_enough` (the content cannot fill today's round), `tomorrow` (a retest
   * passed today: the next one counts only on another day), `fixed`, `not_weak` (not in the list now), `new_today` (weak now but
   * not when today began: its set is ready tomorrow).
   */
  | { kind: "blocked"; reason: "sound" | "not_enough" | "tomorrow" | "fixed" | "not_weak" | "new_today"; tag: string; label: WeakPointLabel };

const vocabIdsOf = (items: readonly DrillItem[]): string[] => {
  const ids = new Set<string>();
  for (const { exercise: ex } of items) {
    if (ex.type === "vocab_match") for (const p of ex.pairs) ids.add(p.vocabId);
    else if (ex.type === "spell_word" || ex.type === "use_in_sentence") ids.add(ex.vocabId);
  }
  return [...ids];
};

/** The drill or retest page of weakness `w` today (the learner's calendar), this round. */
export async function getDrillPage(
  db: DbOrTx, userId: string, now: Date, w: Weakness, mode: DrillMode, content: DrillSessionContent = repoDrillContent, lookups: WeakPointLookups = repoLabelLookups(),
): Promise<DrillPageData> {
  const tag = weaknessTag(w);
  const label = weakPointLabel(w, lookups);
  const blocked = (reason: Extract<DrillPageData, { kind: "blocked" }>["reason"]): DrillPageData => ({ kind: "blocked", reason, tag, label });
  const c = drillContent(content);
  const sound = phonemeDrillOf(c, w);
  if (w.angle === "phoneme" && !sound) return blocked("sound");
  const data = await loadLearnerDrillData(db, userId, now, w.angle === "vocab");
  const tz = resolveTimeZone(data.timeZone);
  const today = localDate(now, tz);
  const ev = evaluateWeakness(data.attempts, w, now, tz);
  const gate = drillGate(data, w, today, now);
  if (!gate.open) {
    if (gate.reason === "fixed") return blocked("fixed");
    return blocked(weakPoints(data.attempts, now, tz).some((p) => p.angle === w.angle && p.key === w.key) ? "new_today" : "not_weak");
  }
  if (mode === "retest" && ev.status === "awaiting_retest" && ev.passedOn === today) return blocked("tomorrow");
  if (gate.round > MAX_DRILL_ROUND) return blocked("not_enough");
  const session = buildDrillSession(data, c, w, today, gate.round);
  if (!session.ok) return blocked(session.reason === "not_enough" ? "not_enough" : "sound");
  const items = mode === "drill" ? session.drill : session.retest;
  const resume = unfinishedSession(data.attempts, w, mode, items, tz, today);
  return {
    kind: "ready", mode, tag, label, angle: w.angle, items, vocabIds: vocabIdsOf(items), meta: { weakness: tag, date: today, round: gate.round },
    before: ev.errorRate, earlier: ev.sessions.filter((x) => x.sessionId !== resume?.sessionId).map((x) => x.score), priorPassOn: ev.passedOn, resume,
    explainTh: sound?.tipTh ?? null,
  };
}
