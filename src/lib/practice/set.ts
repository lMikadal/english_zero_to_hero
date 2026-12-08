// A practice set (เลือกฝึกเอง, docs/plans/replay-plan.md section 9): up to 10 exercises of one skill drawn from the finished
// lessons, mixed across days. The n-th set of a local date is always the same, so a reload shows the same questions and
// POST /api/practice/complete rebuilds it to score the session. Pure and client-safe: data comes in as arguments.
import { PRACTICE_SET_MAX_N, REPLAY_SKILLS, type ReplaySkill } from "@/lib/attempts/contract";
import type { Exercise, Lesson, Section } from "@/lib/content/schema";
import { isDrillable } from "@/lib/drills/pools";
import { seededRank } from "@/lib/drills/seed";

export const PRACTICE_SET_SIZE = 10;
/** Fewer candidates than this: no set (the page says there is not enough yet). */
export const PRACTICE_SET_MIN = 3;
/** At most this many items of one lesson in a set while other lessons still have candidates. */
export const PRACTICE_SET_PER_LESSON = 3;

export type SetLesson<L extends Pick<Lesson, "sections"> = Pick<Lesson, "sections">> = { day: number; lesson: L };
export type SetItem = { day: number; exercise: Exercise; section: Pick<Section, "skill" | "title"> };
/** What the /practice card shows: the candidates of each skill, and whether a lesson finished today is not in them yet. */
export type PracticeSetOverview = { counts: Record<ReplaySkill, number>; laterToday: boolean };

/**
 * The done days finished before `cutoff` (the local midnight that began the set's date), in day order, with their lesson.
 * A lesson finished during the day joins tomorrow's sets, so the set of a date never moves whatever the learner does that
 * day (the rule of the weakness drills, src/lib/drills/session.ts). A missing or broken lesson file only loses its exercises.
 */
export function lessonsFinishedBefore<L>(doneDays: readonly { day: number; completedAt: Date }[], cutoff: Date, lesson: (day: number) => L | null): { day: number; lesson: L }[] {
  const out: { day: number; lesson: L }[] = [];
  for (const d of [...doneDays].sort((a, b) => a.day - b.day)) {
    if (d.completedAt.getTime() >= cutoff.getTime()) continue;
    try {
      const l = lesson(d.day);
      if (l) out.push({ day: d.day, lesson: l });
    } catch {
      // a broken lesson file (content:validate reports it)
    }
  }
  return out;
}

/** Every exercise of the skill's sections (as a replay of that skill plays them) that a set may use: no info cards, no long tasks. */
export function setCandidates(lessons: readonly SetLesson[], skill: ReplaySkill): SetItem[] {
  const out: SetItem[] = [];
  for (const { day, lesson } of lessons) {
    for (const section of lesson.sections) {
      if (section.skill !== skill) continue;
      for (const exercise of section.exercises) {
        if (isDrillable(exercise)) out.push({ day, exercise, section: { skill: section.skill, title: section.title } });
      }
    }
  }
  return out;
}

export function setCandidateCounts(lessons: readonly SetLesson[]): Record<ReplaySkill, number> {
  return Object.fromEntries(REPLAY_SKILLS.map((s) => [s, setCandidates(lessons, s).length])) as Record<ReplaySkill, number>;
}

const seedOf = (skill: ReplaySkill, date: string, n: number) => `practice-set|${skill}|${date}|${n}`;

/**
 * seededRank with a murmur3 finaliser on top: FNV-1a alone keeps ids that differ only in their last characters (d001-listen-01,
 * d001-listen-02) close together, which would keep one lesson's items next to each other in the shown order.
 */
function hashRank(seed: string, id: string): number {
  let h = seededRank(seed, id);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * One set: repeatedly take the next item of a lesson, choosing among the lessons that gave fewer than PRACTICE_SET_PER_LESSON
 * (all lessons with candidates left once none is under the cap) the one whose next item was used least in the earlier sets
 * of the day, then the one that gave fewest, then by the seed. Within a lesson: least used first, then by the seed.
 * The result is shown in seed order, so days are mixed.
 */
function pickSet(all: readonly SetItem[], used: ReadonlyMap<string, number>, seed: string): SetItem[] {
  // each rank is computed once: the sorts below ask for the same ones many times
  const ranks = new Map<string, number>();
  const rank = (_seed: string, id: string): number => {
    let r = ranks.get(id);
    if (r === undefined) ranks.set(id, (r = hashRank(seed, id)));
    return r;
  };
  const usedOf = (it: SetItem) => used.get(it.exercise.id) ?? 0;
  const byDay = new Map<number, SetItem[]>();
  for (const it of all) byDay.set(it.day, [...(byDay.get(it.day) ?? []), it]);
  for (const list of byDay.values()) {
    list.sort((a, b) => usedOf(a) - usedOf(b) || rank(seed, a.exercise.id) - rank(seed, b.exercise.id) || (a.exercise.id < b.exercise.id ? -1 : 1));
  }
  const picks = new Map<number, number>();
  const out: SetItem[] = [];
  while (out.length < PRACTICE_SET_SIZE) {
    const left = [...byDay.keys()].filter((d) => byDay.get(d)!.length > 0);
    if (left.length === 0) break;
    const under = left.filter((d) => (picks.get(d) ?? 0) < PRACTICE_SET_PER_LESSON);
    const pool = under.length > 0 ? under : left;
    pool.sort(
      (a, b) =>
        usedOf(byDay.get(a)![0]) - usedOf(byDay.get(b)![0]) ||
        (picks.get(a) ?? 0) - (picks.get(b) ?? 0) ||
        rank(seed, `day:${a}`) - rank(seed, `day:${b}`) ||
        a - b,
    );
    const day = pool[0];
    out.push(byDay.get(day)!.shift()!);
    picks.set(day, (picks.get(day) ?? 0) + 1);
  }
  return out.sort((a, b) => rank(seed, a.exercise.id) - rank(seed, b.exercise.id) || (a.exercise.id < b.exercise.id ? -1 : 1));
}

/**
 * The n-th set (1 first) of `skill` on local date `date` from `lessons` (the lessons finished before that date began).
 * Sets 1..n-1 are built first so that set n prefers what they did not use: another set is new while the pool allows.
 * At most PRACTICE_SET_SIZE items; fewer when the pool is smaller (the caller checks PRACTICE_SET_MIN).
 */
export function buildPracticeSet(lessons: readonly SetLesson[], skill: ReplaySkill, date: string, n: number): SetItem[] {
  const all = setCandidates(lessons, skill);
  if (all.length === 0) return [];
  const used = new Map<string, number>();
  let set: SetItem[] = [];
  for (let m = 1; m <= Math.min(n, PRACTICE_SET_MAX_N); m++) {
    set = pickSet(all, used, seedOf(skill, date, m));
    for (const it of set) used.set(it.exercise.id, (used.get(it.exercise.id) ?? 0) + 1);
  }
  return set;
}

/** The set as the player's sections: one per item, with that item's own section title. */
export function setSections(items: readonly SetItem[]): Section[] {
  return items.map((it) => ({ skill: it.section.skill, title: it.section.title, exercises: [it.exercise] }));
}

/** `?n=` of the set page: absent = 1; 1..PRACTICE_SET_MAX_N written plainly; anything else = "invalid" (a 404). */
export function parseSetN(raw: string | string[] | undefined): number | "invalid" {
  if (raw === undefined) return 1;
  if (typeof raw !== "string" || !/^[1-9]\d{0,1}$/.test(raw)) return "invalid";
  const n = Number(raw);
  return n <= PRACTICE_SET_MAX_N ? n : "invalid";
}

export const practiceSetHref = (skill: ReplaySkill, n: number): string => `/practice/set?skill=${skill}&n=${n}`;
