// Is a typed guess the word of a picture (docs/PROGRESS.md section 8). Client-safe and pure. A spelling check only: it
// deliberately does not use normalizeAnswer / matchesAny (src/lib/answers/), which turn punctuation anywhere into spaces and
// fold contractions and digits for sentences; a one-word answer needs none of that.

/**
 * Invisible characters removed (zero-width space/joiners, BOM, soft hyphen U+00AD, word joiner U+2060), NFKC (fullwidth
 * letters of some phone keyboards become plain ones), lower case, a hyphen becomes a space (ice-cream = ice cream; nothing
 * else is folded: tshirt is not t-shirt), runs of whitespace become one space, trimmed, then ONE trailing full stop dropped.
 * Applied to both sides (the guess and the word/accept), so a hyphen in the content and a space in the guess match too.
 */
export function normalizeGuess(s: string): string {
  const base = s.replace(/[\u200b-\u200d\ufeff\u00ad\u2060]/g, "").normalize("NFKC").toLowerCase().replace(/-/g, " ").replace(/\s+/g, " ").trim();
  return base.endsWith(".") ? base.slice(0, -1).trim() : base;
}

/** True when the guess, normalised, is the word or one of `accept` (normalised the same way). An empty guess never is. */
export function isRightGuess(guess: string, word: string, accept: readonly string[] = []): boolean {
  const g = normalizeGuess(guess);
  return g !== "" && [word, ...accept].some((w) => normalizeGuess(w) === g);
}
