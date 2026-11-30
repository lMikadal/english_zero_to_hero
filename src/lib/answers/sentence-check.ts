// use_in_sentence: the checks that need no AI, so an empty or off-topic answer earns nothing. Client-safe and pure; the
// device (before the learner may rate) and the server (before anything is stored) run this same function.
//
// "A form of the word" is what the content rules mean by it (lexicon.ts usageForms): the headword, the forms the bank entry
// lists, and its regular -s / -es / -ing / -ed; a two-word entry counts by its head word. Deliberately NOT folded here:
//  - digits ("11" is not "eleven"): the tokens are letters only;
//  - contractions ("I'm" does not hold "am"): tokens are compared as written, only a 's on the word itself is looked
//    through (my friend's house);
//  - (one fold IS added to the lexicon's forms: a verb's doubled final consonant, see sentenceForms)
//  - the helper word of a two-word form ("more delicious" does not make "more" a form of "delicious").
// A two-word entry needs its other word too, as written, anywhere in the sentence ("get up" is not used by "I get a book").
// Known limit without AI: the same spelling with another meaning counts (the noun "can" is satisfied by the modal, "leave"
// by the direction "left").
import { headIndex, listedAlternatives, usageForms, type FormSource } from "@/lib/content/rules/lexicon";
import { countWords } from "./words";

/** Fewer words than this is not a sentence. */
export const MIN_SENTENCE_WORDS = 3;
/** The longest sentence that is stored (the attempts contract caps the text at the same number). */
export const MAX_SENTENCE_CHARS = 500;

/** winning, planned, travelled: one vowel + one consonant (never w, x, y) at the end of a verb. */
const DOUBLES = /[^aeiou][aeiou][^aeiouwxy]$/;

export function sentenceForms(entry: FormSource): Set<string> {
  const forms = usageForms(entry);
  // The lexicon doubles a final consonant only for the few verbs the content rules needed. A learner's sentence must not be
  // refused because "winning" is missing there, so here the doubled -ing / -ed of any such verb counts as well.
  const parts = entry.word.toLowerCase().trim().split(/\s+/);
  const head = parts[headIndex(entry)] ?? "";
  if (entry.pos === "verb" && DOUBLES.test(head)) for (const end of ["ing", "ed"]) forms.add(`${head}${head.slice(-1)}${end}`);
  if (entry.word.trim().split(/\s+/).length > 1) return forms; // head-word logic of the lexicon
  const alternatives = listedAlternatives(entry);
  const own = new Set([entry.word.toLowerCase(), ...alternatives.filter((a) => !/\s/.test(a))]);
  for (const a of alternatives) {
    const parts = a.split(/\s+/);
    for (const helper of parts.slice(0, -1)) if (!own.has(helper)) forms.delete(helper);
  }
  return forms;
}

/** Lower-case letter tokens as written; a trailing 's is dropped (friend's -> friend). No contraction is expanded. */
function tokens(text: string): string[] {
  return (text.toLowerCase().replace(/[’‘ʼ´`]/g, "'").match(/[a-z]+(?:'[a-z]+)*/g) ?? []).map((t) => (t.endsWith("'s") ? t.slice(0, -2) : t));
}

export type SentenceCheck = { words: number; hasWord: boolean; enoughWords: boolean; tooLong: boolean; ok: boolean };

export function checkSentence(text: string, entry: FormSource, minWords = MIN_SENTENCE_WORDS): SentenceCheck {
  const forms = sentenceForms(entry);
  const written = tokens(text);
  const parts = entry.word.toLowerCase().trim().split(/\s+/);
  const rest = parts.filter((_, i) => i !== headIndex(entry));
  const hasWord = written.some((t) => forms.has(t)) && rest.every((p) => written.includes(p));
  const words = countWords(text);
  const enoughWords = words >= minWords;
  const tooLong = text.trim().length > MAX_SENTENCE_CHARS;
  return { words, hasWord, enoughWords, tooLong, ok: hasWord && enoughWords && !tooLong };
}
