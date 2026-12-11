// Is a typed guess the word of a picture (docs/PROGRESS.md section 8). Client-safe and pure. A spelling check only: it
// deliberately does not use normalizeAnswer / matchesAny (src/lib/answers/), which turn punctuation anywhere into spaces and
// fold contractions and digits for sentences; a one-word answer needs none of that.

/**
 * NFKC (fullwidth letters of some phone keyboards become plain ones), zero-width characters removed, lower case, runs of
 * whitespace become one space, trimmed, then ONE trailing full stop dropped (and trimmed again).
 */
export function normalizeGuess(s: string): string {
  const base = s.replace(/[​-‍﻿]/g, "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  return base.endsWith(".") ? base.slice(0, -1).trim() : base;
}

/** True when the guess, normalised, is the word or one of `accept` (normalised the same way). An empty guess never is. */
export function isRightGuess(guess: string, word: string, accept: readonly string[] = []): boolean {
  const g = normalizeGuess(guess);
  return g !== "" && [word, ...accept].some((w) => normalizeGuess(w) === g);
}
