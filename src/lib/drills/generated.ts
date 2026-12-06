// Vocab drill items generated from the word bank, with the exercise types lessons already use (spell_word, use_in_sentence,
// vocab_match). Graded by the same gradeExercise as lessons. Client-safe.
import { isRetryable } from "@/lib/answers/grade";
import type { Exercise } from "@/lib/content/schema";
import type { DrillItem, DrillSection } from "./types";

/** `g.<kind>.<vocab id>[.<vocab id>...]`: never a lesson (`d…`) or checkpoint (`c…`) id. */
export const GENERATED_ID_PATTERN = /^g\.(spell|use|match)(\.v-[a-z0-9]+(?:-[a-z0-9]+)*)+$/;
export type GeneratedKind = "spell" | "use" | "match";

export const isGeneratedId = (id: string): boolean => GENERATED_ID_PATTERN.test(id);

/** A match id lists its words sorted, so the same group always has the same id. */
export function generatedId(kind: GeneratedKind, vocabIds: readonly string[]): string {
  const ids = kind === "match" ? [...vocabIds].sort() : [...vocabIds];
  return `g.${kind}.${ids.join(".")}`;
}

export const VOCAB_DRILL_SECTION: DrillSection = { skill: "writing", title: { en: "Vocabulary", th: "ฝึกคำศัพท์" } };

// easy to hard: recognise the meaning, then spell the word, then use it in a sentence
const LEVEL = { match: 1, spell: 2, use: 3 } as const;

const item = (exercise: Exercise, day: number, kind: GeneratedKind): DrillItem => ({
  id: exercise.id, exercise, section: VOCAB_DRILL_SECTION, day, graded: isRetryable(exercise.type), difficulty: LEVEL[kind] * 1000 + day,
});

export function spellItem(vocabId: string, day: number): DrillItem {
  return item({ id: generatedId("spell", [vocabId]), type: "spell_word", instruction: { th: "ฟังแล้วสะกดคำ" }, vocabId }, day, "spell");
}

/** Self-rated (no score): drills only, never a retest. Model sentences come from the word's bank examples. */
export function useItem(vocabId: string, word: string, day: number): DrillItem {
  return item(
    { id: generatedId("use", [vocabId]), type: "use_in_sentence", instruction: { th: "แต่งประโยคด้วยคำนี้" }, vocabId, prompt: `เขียนประโยคภาษาอังกฤษหนึ่งประโยคที่ใช้คำว่า ${word}` },
    day,
    "use",
  );
}

export function matchItem(words: readonly { id: string; day: number }[]): DrillItem {
  return item(
    { id: generatedId("match", words.map((w) => w.id)), type: "vocab_match", instruction: { th: "จับคู่คำกับความหมายภาษาไทย" }, pairs: words.map((w) => ({ vocabId: w.id })) },
    Math.max(...words.map((w) => w.day)),
    "match",
  );
}
