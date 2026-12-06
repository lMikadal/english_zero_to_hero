// Pure grading shared by the client (instant feedback) and the server (what is stored).
// Client-safe: imports only types, plus normalize. Rules are documented in docs/ARCHITECTURE.md section 5.1
// and docs/CONTENT_SCHEMA.md. Every score is a fraction 0..1; null means "not scored".
import type { AttemptAnswer } from "@/lib/attempts/contract";
import type { Exercise, ExerciseType } from "@/lib/content/schema";
import { matchesAny } from "./normalize";
import { MAX_ROLEPLAY_REPLY_CHARS } from "./roleplay";
import { checkSentence } from "./sentence-check";
import { countWords } from "./words";
import { isSpelledRight } from "./spell-word";

/**
 * `items` is set for multi-item types (minimal_pair, read_passage, fill_blank, vocab_match), one boolean per item
 * in exercise order, so components can highlight which item was wrong.
 */
export type Grade = { correct: boolean; score: number | null; items?: boolean[] };
export type GradeError = { error: "kind_mismatch" | "unsupported" };

/** Shown to the learner but never stored as an attempt. */
export const UNGRADED_TYPES = ["phoneme_intro", "grammar_note"] as const;

/** The 13 types that appear in days 1-7, the grammar_note card, spell_word, use_in_sentence and roleplay (a roleplay without scripted `turns` is still `unsupported`). */
export const SUPPORTED_TYPES = [
  "phoneme_intro", "minimal_pair", "repeat_after_me", "listen_choose", "dictation", "shadowing", "speak_answer",
  "read_passage", "arrange_words", "fill_blank", "translate_th_en", "free_write", "vocab_match", "grammar_note", "spell_word", "use_in_sentence", "roleplay",
] as const satisfies readonly ExerciseType[];

/** Auto-graded types: the only ones that come back in the end-of-lesson retry round. */
export const RETRYABLE_TYPES = [
  "listen_choose", "read_passage", "minimal_pair", "dictation", "translate_th_en", "arrange_words", "fill_blank", "vocab_match", "spell_word",
] as const satisfies readonly ExerciseType[];

export function isRetryable(type: ExerciseType): boolean {
  return (RETRYABLE_TYPES as readonly string[]).includes(type);
}

export { countWords } from "./words";

const MISMATCH: GradeError = { error: "kind_mismatch" };

/** Fully right is `correct`; the score is the fraction of right items. */
function fraction(items: boolean[]): Grade {
  const right = items.filter(Boolean).length;
  return { correct: right === items.length, score: items.length === 0 ? 0 : right / items.length, items };
}
const exact = (ok: boolean): Grade => ({ correct: ok, score: ok ? 1 : 0 });

/**
 * The words an exercise names only by vocab id (spell_word): the caller looks them up, the device in the page's VocabLookup
 * and the server in the bank, so both grade against the same spellings. An entry without `spellings` counts by its `word`.
 */
export type GradeWords = (vocabId: string) => { word?: string; spellings?: readonly string[]; pos?: string; forms?: Record<string, string> } | null | undefined;

/**
 * Checklist ticks (free_write / speak_answer with a `checklist`) must be one per item of THIS exercise's list; ticks for an
 * exercise without a list are not an answer to it. No ticks at all is fine (an answer an older build queued offline).
 */
function ticksFit(ex: Exercise, answer: AttemptAnswer): boolean {
  const ticks = "checklist" in answer ? answer.checklist : undefined;
  if (ticks === undefined) return true;
  const list = ex.type === "free_write" || ex.type === "speak_answer" ? ex.checklist : undefined;
  return list !== undefined && ticks.length === list.length;
}

export function gradeExercise(ex: Exercise, answer: AttemptAnswer, words?: GradeWords): Grade | GradeError {
  if (!ticksFit(ex, answer)) return MISMATCH;
  switch (ex.type) {
    case "listen_choose":
      if (answer.kind !== "choice" || answer.selected >= ex.choices.length) return MISMATCH;
      return exact(answer.selected === ex.answer);
    case "read_passage":
      if (answer.kind !== "choices" || answer.selected.length !== ex.questions.length) return MISMATCH;
      return fraction(ex.questions.map((q, i) => answer.selected[i] === q.answer));
    case "minimal_pair":
      if (answer.kind !== "pairs" || answer.selected.length !== ex.pairs.length) return MISMATCH;
      return fraction(ex.pairs.map((p, i) => answer.selected[i] === p.answer));
    case "dictation":
      return answer.kind === "text" ? exact(matchesAny(answer.text, [...(ex.accept ?? []), ex.audioText], ex)) : MISMATCH;
    case "translate_th_en":
      return answer.kind === "text" ? exact(matchesAny(answer.text, ex.accept, ex)) : MISMATCH;
    case "spell_word": {
      if (answer.kind !== "text") return MISMATCH;
      const entry = words?.(ex.vocabId);
      const spellings = entry?.spellings ?? (entry?.word ? [entry.word] : []);
      // a word nobody can look up cannot be graded: say so rather than store a wrong answer
      return spellings.length === 0 ? { error: "unsupported" } : exact(isSpelledRight(answer.text, spellings));
    }
    case "arrange_words":
      return answer.kind === "text" ? exact(matchesAny(answer.text, [ex.answer, ...(ex.accept ?? [])])) : MISMATCH;
    case "fill_blank":
      if (answer.kind !== "texts" || answer.texts.length !== ex.answer.length) return MISMATCH;
      return fraction(ex.answer.map((a, i) => matchesAny(answer.texts[i], [a], ex)));
    case "vocab_match": {
      if (answer.kind !== "match") return MISMATCH;
      const keys = Object.keys(answer.pairs);
      if (keys.length !== ex.pairs.length || !ex.pairs.every((p) => Object.hasOwn(answer.pairs, p.vocabId))) return MISMATCH;
      return fraction(ex.pairs.map((p) => answer.pairs[p.vocabId] === p.vocabId));
    }
    case "repeat_after_me":
    case "shadowing":
    case "speak_answer":
      // the speaking types take the rating only; a typed text belongs to use_in_sentence
      return answer.kind === "self" && answer.text === undefined ? { correct: answer.rating === "ok", score: null } : MISMATCH;
    case "use_in_sentence": {
      // Self-rated like speak_answer (never scored), but the rating only counts for a sentence that passes the automatic
      // checks (a form of the word, three words, the size cap): the device asks for that before it shows the rating buttons,
      // so anything else is not an answer to this exercise.
      if (answer.kind !== "self" || answer.text === undefined) return MISMATCH;
      const entry = words?.(ex.vocabId);
      if (!entry?.word || !entry.pos) return { error: "unsupported" };
      return checkSentence(answer.text, { word: entry.word, pos: entry.pos, forms: entry.forms }).ok ? { correct: answer.rating === "ok", score: null } : MISMATCH;
    }
    case "roleplay": {
      // One self-rated answer for the whole scripted conversation, never scored (like speak_answer). `correct` = the learner
      // ticked every goal. The answer must fit THIS lesson's script (one entry per turn, one tick per goal) and a typed reply
      // must be what the device lets through (trimmed, not empty, within the cap): anything else is not an answer to it.
      if (!ex.turns) return { error: "unsupported" }; // no script: the future AI mode
      if (answer.kind !== "roleplay" || answer.turns.length !== ex.turns.length || answer.goals.length !== ex.goals.length) return MISMATCH;
      const typedOk = answer.turns.every((t) => t.mode !== "typed" || (t.text !== "" && t.text === t.text.trim() && t.text.length <= MAX_ROLEPLAY_REPLY_CHARS));
      return typedOk ? { correct: answer.goals.every(Boolean), score: null } : MISMATCH;
    }
    case "free_write":
      return answer.kind === "text" ? { correct: countWords(answer.text) >= ex.minWords, score: null } : MISMATCH;
    default:
      return { error: "unsupported" }; // phoneme_intro, grammar_note
  }
}

/** attemptNo 2 (the end-of-lesson retry round) only exists for retryable types; the API rejects the rest as `invalid`. */
export function isAttemptNoAllowed(type: ExerciseType, attemptNo: 1 | 2): boolean {
  return attemptNo === 1 || isRetryable(type);
}

/**
 * What the feedback bar shows after a wrong answer: one entry per item (choices may contain commas, so
 * the entries are never joined). Empty when there is nothing to reveal.
 */
export function correctAnswerText(ex: Exercise): string[] {
  switch (ex.type) {
    case "listen_choose": return [ex.choices[ex.answer]];
    case "read_passage": return ex.questions.map((q) => q.choices[q.answer]);
    case "minimal_pair": return ex.pairs.map((p) => p[p.answer]);
    case "dictation": return [ex.audioText];
    case "translate_th_en": return [ex.accept[0]];
    case "arrange_words": return [ex.answer];
    case "fill_blank": return [...ex.answer];
    default: return [];
  }
}
