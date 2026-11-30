// use_in_sentence: the checks that need no AI, so an empty or off-topic answer earns nothing. Client-safe and pure; the
// device (before the learner may rate) and the server (before anything is stored) run this same function.
//
// "A form of the word" is what the content rules mean by it (lexicon.ts usageForms): the headword, the forms the bank entry
// lists, and its regular -s / -es / -ing / -ed; a two-word entry counts by its head word. Deliberately NOT folded here:
//  - digits ("11" is not "eleven"): the tokens are letters only;
//  - contractions of a pronoun ("I'm" does not hold "am", "he's" / "I'd" are ambiguous): tokens are compared as written,
//    only a 's on the word itself is looked through (my friend's house). A NEGATIVE is different: it is one auxiliary and
//    nothing else, so can't / cannot hold "can", won't "will", doesn't "does" (see NEGATIVES);
//  - (two folds ARE added to the lexicon's forms, see sentenceForms: a verb's doubled final consonant, and the entry's other
//    spelling inflected like the headword: colors, grayer, traveled)
//  - the helper word of a two-word form ("more delicious" does not make "more" a form of "delicious").
// A two-word entry needs its other word too, as written, anywhere in the sentence ("get up" is not used by "I get a book").
// Known limit without AI: the same spelling with another meaning counts (the noun "can" is satisfied by the modal, "leave"
// by the direction "left").
import { headIndex, listedAlternatives, regularForms, usageForms, type FormSource } from "@/lib/content/rules/lexicon";
import { countWords } from "./words";

/** How many model sentences the player shows after the check: the item's `samples`, else the bank entry's first examples. */
export const MAX_MODEL_SENTENCES = 2;
/** Fewer words than this is not a sentence. */
export const MIN_SENTENCE_WORDS = 3;
/**
 * The longest sentence that is stored, in UTF-16 units (`.length`, what the textarea's maxLength counts too). The attempts
 * contract carries the same number but counts code points, so it is looser and never refuses what passed here.
 */
export const MAX_SENTENCE_CHARS = 500;

/** winning, planned, travelled: one vowel + one consonant (never w, x, y) at the end of a verb. */
const DOUBLES = /[^aeiou][aeiou][^aeiouwxy]$/;

/**
 * travel, cancel: more than one syllable, ending in one vowel + l. British spelling doubles that l (travelled), American does
 * not (traveled). Only this shape: undoubling any other listed past would make another word (hopped -> hoped, planned -> planed).
 */
const L_UNDOUBLED_IN_US = /[aeiou].*[^aeiou][aeiou]l$/;
const SPELLING_KEYS = ["usSpelling", "ukSpelling"];

/**
 * The entry's other spelling (colour -> color) inflected like the headword: its regular -s / -ing / -ed where the entry lists
 * none, and every listed form that is headword + ending, respelled (colours -> colors, greyer -> grayer). Nothing else.
 */
function otherSpellingForms(entry: FormSource, head: string): string[] {
  const listed = Object.entries(entry.forms ?? {});
  const out: string[] = [];
  for (const key of SPELLING_KEYS) {
    const other = entry.forms?.[key]?.toLowerCase().trim();
    if (!other || /\s/.test(other)) continue;
    out.push(...regularForms(other, entry));
    for (const [k, value] of listed) {
      if (k === "gradable" || SPELLING_KEYS.includes(k)) continue;
      for (const form of value.toLowerCase().split("/").map((x) => x.trim())) {
        if (form.length > head.length && form.startsWith(head) && !/\s/.test(form)) out.push(`${other}${form.slice(head.length)}`);
      }
    }
  }
  return out;
}

export function sentenceForms(entry: FormSource): Set<string> {
  const forms = usageForms(entry);
  // The lexicon doubles a final consonant only for the few verbs the content rules needed. A learner's sentence must not be
  // refused because "winning" is missing there, so here the doubled -ing / -ed of any such verb counts as well.
  const parts = entry.word.toLowerCase().trim().split(/\s+/);
  const head = parts[headIndex(entry)] ?? "";
  if (entry.pos === "verb" && DOUBLES.test(head)) for (const end of ["ing", "ed"]) forms.add(`${head}${head.slice(-1)}${end}`);
  if (entry.word.trim().split(/\s+/).length > 1) return forms; // head-word logic of the lexicon
  const alternatives = listedAlternatives(entry);
  // The app takes both spellings elsewhere (spell_word): "colors" and "traveled" are the word as well.
  for (const f of otherSpellingForms(entry, head)) forms.add(f);
  if (entry.pos === "verb" && L_UNDOUBLED_IN_US.test(head) && alternatives.includes(`${head}led`)) for (const end of ["ed", "ing"]) forms.add(`${head}${end}`);
  const own = new Set([entry.word.toLowerCase(), ...alternatives.filter((a) => !/\s/.test(a))]);
  for (const a of alternatives) {
    const parts = a.split(/\s+/);
    for (const helper of parts.slice(0, -1)) if (!own.has(helper)) forms.delete(helper);
  }
  return forms;
}

/**
 * A negative and the one auxiliary or modal it is made of, as written (doesn't holds "does", which counts for "do" only because
 * "does" is a form of that entry; isn't counts for "be" only when the entry lists "is"). A closed list: 's and 'd are not here.
 */
const NEGATIVES: Record<string, string> = {
  "can't": "can", cannot: "can", "won't": "will", "shan't": "shall",
  "don't": "do", "doesn't": "does", "didn't": "did",
  "mustn't": "must", "shouldn't": "should", "couldn't": "could", "wouldn't": "would",
  "haven't": "have", "hasn't": "has", "hadn't": "had",
  "isn't": "is", "aren't": "are", "wasn't": "was", "weren't": "were",
};

/**
 * Lower-case letter tokens as written; a trailing 's is dropped (friend's -> friend). A negative is followed by its auxiliary
 * (can't -> can't, can); no other contraction is expanded. Any apostrophe the keyboard gives (' or ’) is the same.
 */
function tokens(text: string): string[] {
  return (text.toLowerCase().replace(/[’‘ʼ´`]/g, "'").match(/[a-z]+(?:'[a-z]+)*/g) ?? []).flatMap((t) => {
    if (t.endsWith("'s")) return [t.slice(0, -2)];
    return Object.hasOwn(NEGATIVES, t) ? [t, NEGATIVES[t]] : [t];
  });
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
