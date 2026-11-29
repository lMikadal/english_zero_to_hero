// use_in_sentence: the checks that need no AI, so an empty or off-topic answer earns nothing. Client-safe and pure.
// "A form of the word" is exactly what the content rules mean by it (lexicon.ts): the headword, the forms the bank entry
// lists, and its regular -s / -es / -ing / -ed; a two-word entry counts by its head word.
import { tokenize, usageForms, type FormSource } from "@/lib/content/rules/lexicon";
import { countWords } from "./grade";

/** Fewer words than this is not a sentence. */
export const MIN_SENTENCE_WORDS = 3;

export type SentenceCheck = { words: number; hasWord: boolean; enoughWords: boolean; ok: boolean };

export function checkSentence(text: string, entry: FormSource, minWords = MIN_SENTENCE_WORDS): SentenceCheck {
  const forms = usageForms(entry);
  const hasWord = tokenize(text).some((t) => forms.has(t));
  const words = countWords(text);
  const enoughWords = words >= minWords;
  return { words, hasWord, enoughWords, ok: hasWord && enoughWords };
}
