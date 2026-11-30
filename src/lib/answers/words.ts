// Counting words the one way (free_write's minimum, use_in_sentence's minimum). Client-safe, no imports.

/** Whitespace-separated chunks that hold at least one letter or digit (punctuation alone is not a word). */
export function countWords(s: string): number {
  return s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
