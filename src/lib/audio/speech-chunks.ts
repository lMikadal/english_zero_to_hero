// Splits a long text into pieces the speech engine can say one by one. Some browsers cut a long utterance (Chrome
// stops network voices after about 15 s), so a long text is spoken as a queue of whole sentences instead.

/**
 * A text up to this length is spoken as one utterance, exactly as given. Longer texts are cut at sentence ends and
 * neighbouring sentences are joined again up to this length: about 10 s at normal speed, 13 s at 0.75×.
 */
export const MAX_CHUNK_CHARS = 150;

/** Words that end in "." but do not end a sentence. Lower-cased, without the final ".". */
const ABBREVIATIONS = new Set(["mr", "mrs", "ms", "dr", "st", "prof", "jr", "sr", "vs", "etc", "e.g", "i.e"]);

/**
 * A sentence ends at `.`, `!` or `?` (and any closing quotes or brackets) followed by space and then a capital letter,
 * a digit or an opening quote. So "How old are you?" when ... stays together, and "7.30" (no space) is never cut.
 */
const SENTENCE_END = /[.!?]+["'”’)\]]*\s+(?=["'“‘(]?[A-Z0-9])/g;

/** Whether `before` ends with an abbreviation; `next` is the first character after the space. */
function isAbbreviation(before: string, next: string): boolean {
  const word = /(\S+)\.$/.exec(before)?.[1]?.replace(/^["'“‘(]+/, "");
  if (!word) return false;
  if (/^[A-Z]$/.test(word)) return true; // an initial: "J. K. Smith"
  // "No." ends a sentence in dialogue ("Leo: No. The sea ...") but "No. 5" is a number.
  if (word.toLowerCase() === "no") return /\d/.test(next);
  return ABBREVIATIONS.has(word.toLowerCase());
}

/** The text's sentences, in order, trimmed. */
function sentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of text.matchAll(SENTENCE_END)) {
    const end = m.index + m[0].trimEnd().length;
    const piece = text.slice(start, end);
    if (isAbbreviation(piece, text.charAt(m.index + m[0].length))) continue;
    out.push(piece.trim());
    start = m.index + m[0].length;
  }
  out.push(text.slice(start).trim());
  return out.filter(Boolean);
}

/**
 * A sentence longer than the limit, cut into pieces that fit: at the last `,` `;` or `:` before the limit, else at the
 * last space. Never inside a word: a word longer than the limit stays whole. Joined with spaces, the pieces are the
 * sentence again.
 */
function cutLong(sentence: string): string[] {
  const out: string[] = [];
  let rest = sentence;
  while (rest.length > MAX_CHUNK_CHARS) {
    const window = rest.slice(0, MAX_CHUNK_CHARS + 1); // a space right at the limit still counts
    let cut = -1;
    for (const m of window.matchAll(/[,;:](?= )/g)) cut = m.index + 1;
    if (cut <= 0) cut = window.lastIndexOf(" ");
    if (cut <= 0) cut = rest.indexOf(" ", MAX_CHUNK_CHARS); // one very long word: cut after it
    if (cut <= 0) break;
    out.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  out.push(rest);
  return out;
}

/**
 * One piece for a short text (unchanged); for a long one, whole sentences joined up to {@link MAX_CHUNK_CHARS}. A single
 * sentence over the limit is cut at a comma, semicolon or colon, else at a space (see {@link cutLong}).
 */
export function splitForSpeech(text: string): string[] {
  if (text.length <= MAX_CHUNK_CHARS) return [text];
  const chunks: string[] = [];
  for (const s of sentences(text).flatMap(cutLong)) {
    const last = chunks.length - 1;
    if (last >= 0 && chunks[last].length + 1 + s.length <= MAX_CHUNK_CHARS) chunks[last] += ` ${s}`;
    else chunks.push(s);
  }
  return chunks;
}
