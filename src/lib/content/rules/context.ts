// What every rule needs, computed once: lessons in day order, the vocab bank, and the lesson that first teaches each word.
import { isBonusFile } from "@/lib/bonus/config";
import type { Checkpoint } from "../checkpoint-schema";
import type { ContentData, LoadedCheckpoint, LoadedLesson, LoadedPhonemeDrill, LoadedPicture } from "../loader";
import type { Lesson, PhonemeDrill, Section, VocabItem } from "../schema";

/**
 * A body of learner-facing text that is read as of one day: a lesson, or a checkpoint (day = afterDay). `ctx.units` holds only
 * those two; a sound drill file is a unit (kind "drill", day 0, one pronunciation section) only in the view that rule
 * phoneme-drill builds to run the lesson sound checks on it (rules/phoneme-drill.ts).
 */
export type Unit = { file: string; day: number; sections: Section[]; kind: "lesson" | "checkpoint" | "drill"; doc: Lesson | Checkpoint | PhonemeDrill };

export type RuleContext = {
  /** Sorted by day. */
  lessons: LoadedLesson[];
  /** Checkpoint files (none in a repo without content/checkpoints/). */
  checkpoints: LoadedCheckpoint[];
  /** Lessons, then checkpoints, sorted by day: what the text rules walk. A checkpoint counts as the text of day `afterDay`. */
  units: Unit[];
  /** vocab id -> entry and its file: the COURSE bank (every vocab file except the bonus decks). Everything that decides
   *  what the course teaches or allows reads this, so a bonus entry can never change it. */
  bank: Map<string, { item: VocabItem; file: string }>;
  /** The bonus deck entries (content/vocab/oxford-3000-bonus/), apart from the course bank: docs/CONTENT_SCHEMA.md "ชุดคำเสริม". */
  bonus: Map<string, { item: VocabItem; file: string }>;
  /** vocab id -> the first lesson that lists it in `vocab`. */
  taughtIn: Map<string, { day: number; file: string }>;
  /** Sound drill files (content/drills/), sorted by file name: only rule phoneme-drill reads them. */
  drills: LoadedPhonemeDrill[];
  /** Word pictures (content/jigsaw/), as loaded: only rule jigsaw reads them. */
  pictures: LoadedPicture[];
};

export function buildContext(data: ContentData): RuleContext {
  const lessons = [...data.lessons].sort((a, b) => a.lesson.day - b.lesson.day);
  const checkpoints = [...(data.checkpoints ?? [])].sort((a, b) => a.checkpoint.afterDay - b.checkpoint.afterDay);
  const units: Unit[] = [
    ...lessons.map(({ file, lesson }): Unit => ({ file, day: lesson.day, sections: lesson.sections, kind: "lesson", doc: lesson })),
    ...checkpoints.map(({ file, checkpoint }): Unit => ({ file, day: checkpoint.afterDay, sections: checkpoint.sections, kind: "checkpoint", doc: checkpoint })),
  ].sort((a, b) => a.day - b.day);
  const bank = new Map<string, { item: VocabItem; file: string }>();
  const bonus = new Map<string, { item: VocabItem; file: string }>();
  for (const { file, items } of data.vocab) {
    for (const item of items) if (!bank.has(item.id) && !bonus.has(item.id)) (isBonusFile(file) ? bonus : bank).set(item.id, { item, file });
  }
  const taughtIn = new Map<string, { day: number; file: string }>();
  for (const { file, lesson } of lessons) for (const id of lesson.vocab) if (!taughtIn.has(id)) taughtIn.set(id, { day: lesson.day, file });
  const drills = [...(data.drills ?? [])].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return { lessons, checkpoints, units, bank, bonus, taughtIn, drills, pictures: [...(data.pictures ?? [])] };
}
