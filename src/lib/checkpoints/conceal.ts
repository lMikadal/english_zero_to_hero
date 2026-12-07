// What the monthly checkpoint page sends to the browser (docs/FINDINGS.md "เฉลยอยู่ในข้อมูล"). The sitting is never graded on
// the device (CheckpointPlayer gives every answer the same SAVED result and renders with reveal=false) and the server grades
// from the content files, so the answer key stays on the server. Client-safe (types and pure functions only).
//
// Structure, not memory, keeps it so:
// - `ConcealedByType` has one entry per exercise type (the check under it fails when a type is added to the schema), and
//   `concealExercise` is a switch with a `never` default: a new type cannot be added without deciding what it hides.
// - A removed field is typed `?: never`, so a full `Checkpoint` is NOT assignable to `ConcealedCheckpoint`: the checkpoint
//   screens (CheckpointApp, CheckpointPlayer) cannot be handed the full content by mistake. The other way round, a
//   concealed exercise lacks the fields the graders need, so the server cannot grade from it either.
//
// What stays, on purpose: every text the browser's own speech synthesis speaks (listen_choose / dictation `audioText`, the
// minimal_pair words) and vocab_match, whose two columns are joined by the vocab id the answer itself uses.
import { arrangeTiles, type ArrangeTile } from "@/components/exercises/ui/arrange-tiles";
import type { VocabLookup } from "@/components/exercises/types";
import type { Checkpoint, CheckpointSection } from "@/lib/content/checkpoint-schema";
import type { ExerciseOf, ExerciseType } from "@/lib/content/schema";

/** `T` without the keys `K`, which are declared absent (so the full `T` is not assignable to it). */
type Without<T, K extends keyof T> = Omit<T, K> & { [P in K]?: never };

type ReadQuestion = ExerciseOf<"read_passage">["questions"][number];

/** Per exercise type, what the browser receives. `never` = the type cannot be in a checkpoint (CHECKPOINT_BANNED_TYPES). */
export type ConcealedByType = {
  /** The correct index goes. */
  listen_choose: Without<ExerciseOf<"listen_choose">, "answer">;
  /** The correct index of every question goes. */
  read_passage: Omit<ExerciseOf<"read_passage">, "questions"> & { questions: Without<ReadQuestion, "answer">[] };
  /** The other accepted sentences and the grading flag go; `audioText` stays (the browser speaks it, and it is the answer). */
  dictation: Without<ExerciseOf<"dictation">, "accept" | "strict">;
  /** The answers of the blanks and the grading flag go. */
  fill_blank: Without<ExerciseOf<"fill_blank">, "answer" | "strict">;
  /** The accepted translations and the grading flag go. */
  translate_th_en: Without<ExerciseOf<"translate_th_en">, "accept" | "strict">;
  /**
   * The answer sentence, the other accepted sentences, the validator flag and the words in content order go; the tiles come
   * already shuffled and labelled (arrange-tiles.ts). The answer the browser sends is still the tiles' words in tap order.
   */
  arrange_words: Without<ExerciseOf<"arrange_words">, "words" | "answer" | "accept" | "statementOnly"> & { tiles: ArrangeTile[] };
  /** The model answer (shown only with reveal) and the keywords go. */
  speak_answer: Without<ExerciseOf<"speak_answer">, "sampleAnswer" | "keywords">;
  /** Unchanged: the browser speaks `pair[pair.answer]`, which is one of the two words on screen, so `answer` tells nothing more. */
  minimal_pair: ExerciseOf<"minimal_pair">;
  /** Unchanged: both columns are keyed by the vocab id the answer sends; hiding that needs a new id mapping (a contract change). */
  vocab_match: ExerciseOf<"vocab_match">;
  /** Unchanged: no answer key, the text is what the learner repeats. */
  repeat_after_me: ExerciseOf<"repeat_after_me">;
  /** Unchanged: no answer key, the lines are what the learner repeats. */
  shadowing: ExerciseOf<"shadowing">;
  phoneme_intro: never;
  grammar_note: never;
  free_write: never;
  roleplay: never;
  spell_word: never;
  use_in_sentence: never;
};
// Fails to compile when an exercise type has no entry above (or an entry names a type that does not exist).
type Exhaustive<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const exhaustive: Exhaustive<keyof ConcealedByType, ExerciseType> = true;
void exhaustive;

export type ConcealedOf<T extends ExerciseType> = ConcealedByType[T];
export type ConcealedExercise = ConcealedByType[ExerciseType];
export type ConcealedSection = Omit<CheckpointSection, "exercises"> & { exercises: ConcealedExercise[] };
export type ConcealedCheckpoint = Omit<Checkpoint, "sections"> & { sections: ConcealedSection[] };

/** What vocab_match shows of a word. Everything else of the lookup (`spellings`: the key of spell_word, forms, examples) goes. */
export type ConcealedVocab = Record<string, Without<VocabLookup[string], "spellings" | "pos" | "forms" | "examples">>;

export type ConcealedPage = { checkpoint: ConcealedCheckpoint; vocab: ConcealedVocab };

/** The vocabulary the checkpoint screens need: the words of its vocab_match exercises. */
export const checkpointVocabIds = (cp: Checkpoint): string[] =>
  cp.sections.flatMap((s) => s.exercises).flatMap((e) => (e.type === "vocab_match" ? e.pairs.map((p) => p.vocabId) : []));

export function concealExercise(e: ExerciseOf<ExerciseType>): ConcealedExercise {
  switch (e.type) {
    case "listen_choose": {
      const { answer, ...rest } = e;
      void answer;
      return rest;
    }
    case "read_passage":
      return { ...e, questions: e.questions.map(({ question, choices }) => ({ question, choices })) };
    case "dictation": {
      const { accept, strict, ...rest } = e;
      void accept; void strict;
      return rest;
    }
    case "fill_blank": {
      const { answer, strict, ...rest } = e;
      void answer; void strict;
      return rest;
    }
    case "translate_th_en": {
      const { accept, strict, ...rest } = e;
      void accept; void strict;
      return rest;
    }
    case "arrange_words": {
      const { words, answer, accept, statementOnly, ...rest } = e;
      void statementOnly;
      return { ...rest, tiles: arrangeTiles({ id: e.id, words, answer, accept }) };
    }
    case "speak_answer": {
      const { sampleAnswer, keywords, ...rest } = e;
      void sampleAnswer; void keywords;
      return rest;
    }
    case "minimal_pair":
    case "vocab_match":
    case "repeat_after_me":
    case "shadowing":
      return e;
    case "phoneme_intro":
    case "grammar_note":
    case "free_write":
    case "roleplay":
    case "spell_word":
    case "use_in_sentence":
      // The validator keeps these out of checkpoint files; fail closed rather than send a key nobody decided about.
      throw new Error(`${e.id}: an exercise of type ${e.type} cannot be in a checkpoint`);
    default: {
      const unhandled: never = e;
      throw new Error(`no concealment for ${JSON.stringify(unhandled)}`);
    }
  }
}

/** The checkpoint and its vocabulary as the browser may see them. The server's grading keeps reading the full content. */
export function concealCheckpoint(cp: Checkpoint, vocab: VocabLookup): ConcealedPage {
  return {
    checkpoint: { ...cp, sections: cp.sections.map((s) => ({ ...s, exercises: s.exercises.map(concealExercise) })) },
    vocab: Object.fromEntries(Object.entries(vocab).map(([id, v]) => [id, { word: v.word, th: v.th, ipa: { us: v.ipa.us, uk: v.ipa.uk } }])),
  };
}
