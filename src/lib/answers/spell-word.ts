// spell_word: is the typed word a spelling of the bank entry, and if not, where does it differ.
// Client-safe and pure. The comparison is SPELLING ONLY: normalizeAnswer (case, spaces, . ! ? ,) plus the UK/US pair of
// spelling.ts. It deliberately does not use matchesAny / canonicalAnswer: that folding is for sentences and would make "11"
// the spelling of "eleven", "it is" the spelling of "it's" and "a hundred" the spelling of "one hundred".
import { normalizeAnswer } from "./normalize";
import { foldSpelling, otherSpelling } from "./spelling";

export type SpellEntry = { word: string; forms?: Readonly<Record<string, string>> };
export type DiffChar = { ch: string; ok: boolean };

/** Something that can be spelled from sound: letters and single spaces (no digits, no punctuation). */
const SPELLABLE = /^[a-z]+( [a-z]+)*$/i;

/**
 * Every spelling that is right for the entry: the headword, the other spelling the entry names (`forms.usSpelling` /
 * `forms.ukSpelling` only: no other key of `forms` is a spelling of the headword), and the UK/US pair of spelling.ts.
 * Anything that is not letters and single spaces is left out, so a digit string or a marker can never become an accepted answer.
 */
export function acceptedSpellings(entry: SpellEntry): string[] {
  const out: string[] = [];
  for (const s of [entry.word, entry.forms?.usSpelling, entry.forms?.ukSpelling, otherSpelling(entry.word.toLowerCase())]) {
    if (s && SPELLABLE.test(s) && !out.includes(s)) out.push(s);
  }
  return out;
}

/** The form two spellings are compared in: normalised, each word folded to its UK spelling. Nothing else is folded. */
const spellingKey = (s: string): string => normalizeAnswer(s).split(" ").map(foldSpelling).join(" ");

/** `spellings` = acceptedSpellings of the entry (the player's vocab lookup carries them; the server builds them from the bank). */
export function isSpelledRight(typed: string, spellings: readonly string[]): boolean {
  const key = spellingKey(typed);
  return key !== "" && spellings.some((s) => spellingKey(s) === key);
}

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
