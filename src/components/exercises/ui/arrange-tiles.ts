// The word tiles of an arrange_words exercise, in the order the pool shows them. Pure and client-safe: the lesson player
// builds them in the browser from the full exercise, the checkpoint page builds them on the server (src/lib/checkpoints/
// conceal.ts) so the browser never receives the answer sentence.
import { comparableAnswer } from "@/lib/answers/normalize";
import type { ExerciseOf } from "@/lib/content/schema";
import { shuffleSeeded } from "./shuffle";
import { tileLabel } from "./tile-label";

/** `word` is what the answer sends (the content's own word); `label` is what the tile shows (tile-label.ts). */
export type ArrangeTile = { word: string; label: string };

/** The pool order is a deterministic shuffle that is never a correct sentence (when another order exists). */
export function arrangeTiles(exercise: Pick<ExerciseOf<"arrange_words">, "id" | "words" | "answer" | "accept">): ArrangeTile[] {
  const sentences = [exercise.answer, ...(exercise.accept ?? [])];
  const correct = new Set(sentences.map((a) => comparableAnswer(a)));
  const indexes = exercise.words.map((_, i) => i);
  const order = shuffleSeeded(indexes, exercise.id, (o) => correct.has(comparableAnswer(o.map((i) => exercise.words[i]).join(" "))));
  return order.map((i) => ({ word: exercise.words[i], label: tileLabel(exercise.words[i], sentences) }));
}
