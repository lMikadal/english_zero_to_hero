// Types of the weakness drills (docs/PROGRESS.md 3.1). Client-safe: types only.
import type { Exercise, Section } from "@/lib/content/schema";

export type DrillMode = "drill" | "retest";

/** Where an item is shown (the section skill decides the stored `skill` together with attemptSkill). */
export type DrillSection = { skill: Section["skill"]; title: { en: string; th: string } };

/** One exercise of a drill or retest: a lesson exercise (`dXXX-...`) or one generated from the word bank (`g.spell.v-cat`). */
export type DrillItem = {
  id: string;
  exercise: Exercise;
  section: DrillSection;
  /** The day stored with the attempt: the lesson's day, or the day the word was taught. */
  day: number;
  /** Graded automatically (has a score); only graded items may be in a retest. */
  graded: boolean;
  /** Lower = easier: sets are shown easy to hard. */
  difficulty: number;
};
