// spell_word: is the typed word a spelling of the bank entry, and if not, where does it differ.
// Client-safe and pure. Grading goes through the one normaliser (case, outer spaces, UK/US fold); the diff is only for display.
import { matchesAny, normalizeAnswer } from "./normalize";
import { otherSpelling } from "./spelling";

export type SpellEntry = { word: string; forms?: Readonly<Record<string, string>> };
export type DiffChar = { ch: string; ok: boolean };

/** Every spelling that is right for the entry: the headword, the other spelling the entry names, and the UK/US pair of spelling.ts. */
export function acceptedSpellings(entry: SpellEntry): string[] {
  const out = [entry.word];
  for (const alt of [entry.forms?.usSpelling, entry.forms?.ukSpelling, otherSpelling(entry.word.toLowerCase())]) {
    if (alt && !out.includes(alt)) out.push(alt);
  }
  return out;
}

/** `spellings` = acceptedSpellings of the entry (the player's vocab lookup carries them; the server builds them from the bank). */
export const isSpelledRight = (typed: string, spellings: readonly string[]): boolean => matchesAny(typed, spellings);

/** Longest common subsequence table of two strings. */
function lcsTable(a: string, b: string): number[][] {
  const t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  }
  return t;
}

/**
 * The right spelling and the typed word, letter by letter, with the letters that do not line up marked (`ok: false`):
 * in `target` those are the letters to add or change, in `typed` the ones that are wrong or too many. `fix` = their
 * 1-based positions in the right spelling (spaces not counted). Compared with the accepted spelling closest to the input.
 */
export function spellDiff(typedRaw: string, spellings: readonly string[]): { target: DiffChar[]; typed: DiffChar[]; fix: number[] } {
  const typed = normalizeAnswer(typedRaw);
  let best: { word: string; table: number[][]; cost: number } | null = null;
  for (const spelling of spellings) {
    const word = normalizeAnswer(spelling);
    const table = lcsTable(word, typed);
    const cost = word.length + typed.length - 2 * table[0][0];
    if (!best || cost < best.cost) best = { word, table, cost };
  }
  const { word, table } = best ?? { word: "", table: lcsTable("", typed) };
  const target: DiffChar[] = [];
  const mine: DiffChar[] = [];
  let i = 0;
  let j = 0;
  while (i < word.length && j < typed.length) {
    if (word[i] === typed[j]) { target.push({ ch: word[i++], ok: true }); mine.push({ ch: typed[j++], ok: true }); }
    else if (table[i + 1][j] >= table[i][j + 1]) target.push({ ch: word[i++], ok: false });
    else mine.push({ ch: typed[j++], ok: false });
  }
  while (i < word.length) target.push({ ch: word[i++], ok: false });
  while (j < typed.length) mine.push({ ch: typed[j++], ok: false });
  const fix: number[] = [];
  let n = 0;
  for (const c of target) {
    if (c.ch === " ") continue;
    n++;
    if (!c.ok) fix.push(n);
  }
  return { target, typed: mine, fix };
}

/** For a device with no English voice: the first letter and a blank for every other letter ("f _ _ _ _ _"), and the letter count. */
export function spellingHint(word: string): { pattern: string; letters: number } {
  const chars = [...word.toLowerCase()];
  return { pattern: chars.map((c, i) => (c === " " ? " " : i === 0 ? c : "_")).join(" "), letters: chars.filter((c) => c !== " ").length };
}
