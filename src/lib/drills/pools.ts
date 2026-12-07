// Where the items of a drill come from (docs/PROGRESS.md 3.1, "ที่มาของข้อ"). Every pool is in priority order: the first
// items are the ones to practise first. Pure and client-safe.
import { isRetryable } from "@/lib/answers/grade";
import { attemptSkill } from "@/lib/attempts/derive";
import type { Exercise, Lesson, PhonemeDrill } from "@/lib/content/schema";
import { SKILL_DRILL_LESSON_DAYS, VOCAB_DRILL_MAX_WORDS, VOCAB_MATCH_SIZE } from "@/lib/progress/config";
import { matchItem, spellItem, useItem } from "./generated";
import { seededRank } from "./seed";
import type { DrillItem } from "./types";

export type FinishedLesson = { day: number; lesson: Pick<Lesson, "sections" | "vocab"> };
/** One earlier answer to an exercise (any source): what "answered wrong before" and "least recently done" read. */
export type ExerciseHistory = { exerciseId: string; score: number | null; createdAt: Date };

/**
 * Exercises a drill may use: everything that records an answer, except the long challenge tasks (free_write, roleplay, a
 * speak_answer with a checklist) which are not drill material.
 */
export function isDrillable(ex: Exercise): boolean {
  switch (ex.type) {
    case "phoneme_intro":
    case "grammar_note":
    case "free_write":
    case "roleplay":
      return false;
    case "speak_answer":
      return !ex.checklist;
    default:
      return true;
  }
}

function lessonItems(lessons: readonly FinishedLesson[], keep: (skill: string, ex: Exercise) => boolean): DrillItem[] {
  const out: DrillItem[] = [];
  for (const { day, lesson } of lessons) {
    let position = 0;
    for (const section of lesson.sections) {
      for (const exercise of section.exercises) {
        position += 1;
        if (!isDrillable(exercise) || !keep(attemptSkill(section, exercise), exercise)) continue;
        out.push({
          id: exercise.id, exercise, section: { skill: section.skill, title: section.title }, day, graded: isRetryable(exercise.type),
          difficulty: day * 1000 + position,
        });
      }
    }
  }
  return out;
}

const bySeed = (seed: string) => (a: { id: string }, b: { id: string }) => seededRank(seed, a.id) - seededRank(seed, b.id) || (a.id < b.id ? -1 : 1);

/**
 * Exercises of one type from the finished lessons: the ones answered wrong before first (any graded answer below full
 * marks), then the least recently done (never done counts as least recent); ties by the seed.
 */
export function exerciseTypePool(type: string, lessons: readonly FinishedLesson[], history: readonly ExerciseHistory[], seed: string): DrillItem[] {
  const wrong = new Set<string>();
  const last = new Map<string, number>();
  for (const h of history) {
    if (h.score !== null && h.score < 1 - 1e-9) wrong.add(h.exerciseId);
    last.set(h.exerciseId, Math.max(last.get(h.exerciseId) ?? -Infinity, h.createdAt.getTime()));
  }
  const tie = bySeed(seed);
  const lastOf = (id: string) => last.get(id) ?? -Infinity;
  return lessonItems(lessons, (_, ex) => ex.type === type).sort(
    (a, b) => Number(wrong.has(b.id)) - Number(wrong.has(a.id)) || (lastOf(a.id) === lastOf(b.id) ? tie(a, b) : lastOf(a.id) - lastOf(b.id)),
  );
}

/**
 * A mix of one skill's exercises (the skill an attempt of the exercise is stored with) from the last 14 finished lesson
 * days: each type's exercises in seed order, the types taken in turn so neighbours differ.
 */
export function skillPool(skill: string, lessons: readonly FinishedLesson[], seed: string): DrillItem[] {
  const recent = [...lessons].sort((a, b) => b.day - a.day).slice(0, SKILL_DRILL_LESSON_DAYS);
  const tie = bySeed(seed);
  const byType = new Map<string, DrillItem[]>();
  for (const it of lessonItems(recent, (s) => s === skill).sort(tie)) {
    const list = byType.get(it.exercise.type) ?? [];
    list.push(it);
    byType.set(it.exercise.type, list);
  }
  const queues = [...byType.values()]; // in order of each type's first item in seed order
  const out: DrillItem[] = [];
  for (let i = 0; queues.some((q) => i < q.length); i++) for (const q of queues) if (i < q.length) out.push(q[i]);
  return out;
}

/**
 * The words of a vocab drill: the weak word first, then the learner's other weak words, then the often forgotten ones,
 * only words taught in a finished lesson, each once, at most `max`. Empty when the weak word itself is not such a word.
 */
export function vocabDrillWords(args: {
  target: string;
  taughtDay: ReadonlyMap<string, number>;
  weakVocab: readonly string[];
  forgotten: readonly string[];
  max?: number;
  /**
   * The English word of an id. The bank has entries that share a word (v-switch, v-switch-verb): one card per word only,
   * the first one met (so the weak word wins), or a match item would hold two identical words and a spell set the same
   * spelling twice. Without it, ids are only deduplicated.
   */
  word?(id: string): string | null;
}): string[] {
  if (!args.taughtDay.has(args.target)) return [];
  const max = args.max ?? VOCAB_DRILL_MAX_WORDS;
  const key = (id: string) => (args.word?.(id) ?? id).trim().toLowerCase();
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of [args.target, ...args.weakVocab, ...args.forgotten]) {
    if (out.length >= max) break;
    if (!args.taughtDay.has(id) || seen.has(key(id))) continue;
    seen.add(key(id));
    out.push(id);
  }
  return out;
}

/** Split into ceil(n / 4) groups whose sizes differ by at most one; groups of one word are dropped (nothing to match). */
function groups<T>(list: readonly T[]): T[][] {
  const k = Math.ceil(list.length / VOCAB_MATCH_SIZE);
  const out: T[][] = Array.from({ length: k }, () => []);
  list.forEach((x, i) => out[i % k].push(x));
  return out.filter((g) => g.length >= 2);
}

/**
 * Generated items for the drill words (`words[0]` is the weak word): a matching round (grouping A), one sentence per word,
 * one spelling per word, then a second matching round in another grouping (B) for the retest. Duplicates are dropped.
 */
export function vocabPool(words: readonly { id: string; word: string; day: number }[], seed: string): DrillItem[] {
  const grouping = (salt: string) => groups([...words].sort((a, b) => seededRank(seed, `${salt}:${a.id}`) - seededRank(seed, `${salt}:${b.id}`) || (a.id < b.id ? -1 : 1))).map(matchItem);
  const all = [...grouping("a"), ...words.map((w) => useItem(w.id, w.word, w.day)), ...words.map((w) => spellItem(w.id, w.day)), ...grouping("b")];
  const seen = new Set<string>();
  return all.filter((it) => !seen.has(it.id) && Boolean(seen.add(it.id)));
}

/**
 * The day a sound drill answer is stored with: the first finished lesson that teaches the sound (a phoneme_intro of that code,
 * or an exercise tagged with it), else the latest finished lesson; null when no lesson is finished. It must be a finished
 * day: POST /api/attempts stores a drill answer only for a day that is done.
 */
export function phonemeDrillDay(code: string, lessons: readonly FinishedLesson[]): number | null {
  const sorted = [...lessons].sort((a, b) => a.day - b.day);
  const teaches = sorted.find((l) => l.lesson.sections.some((s) => s.exercises.some((e) => (e.type === "phoneme_intro" && e.phoneme === code) || (e.phonemes ?? []).includes(code))));
  return teaches?.day ?? sorted.at(-1)?.day ?? null;
}

/** Lists taken in turn: the first of each, then the second of each ... */
function inTurn<T>(lists: readonly (readonly T[])[]): T[] {
  const out: T[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

/**
 * The items of a sound drill file. Within a difficulty the types are taken in turn (each type's items, and the order of the
 * types, shuffled by the seed); then the difficulties are taken in turn (1, 2, 3, 1, 2, 3 ...). So every round's drill mixes
 * listening and speaking items, easy and hard, and planRound shows each set easy to hard.
 */
export function phonemePool(drill: PhonemeDrill, day: number, seed: string): DrillItem[] {
  const tie = bySeed(seed);
  const levels = [1, 2, 3].map((d) => {
    const byType = new Map<string, PhonemeDrill["exercises"]>();
    for (const e of drill.exercises.filter((x) => x.difficulty === d).sort(tie)) byType.set(e.type, [...(byType.get(e.type) ?? []), e]);
    return inTurn([...byType.values()]); // in order of each type's first item in seed order
  });
  return inTurn(levels).map((ex) => ({ id: ex.id, exercise: ex, section: { skill: "pronunciation", title: drill.title }, day, graded: isRetryable(ex.type), difficulty: ex.difficulty }));
}
