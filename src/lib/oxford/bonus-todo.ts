// The work list for the bonus decks (docs/CONTENT_SCHEMA.md "ชุดคำเสริม"): the Oxford 3000 rows no bank word matches
// (`pnpm vocab:oxford ... --missing`), minus
//   (A) rows whose headword is a listed form of a bank word (best = good, him = he): already taught as a form, no card;
//   rows a bonus deck already has (same headword, a compatible part of speech).
// Every other row is ONE entry to write. A row with several parts of speech ("above" prep., adv.) gets the first listed
// as `pos` (the bank does the same: one entry per row, the sense the gloss and examples teach); the others are in `otherPos`.
// (B) A headword the bank already teaches under another part of speech is flagged `sameHeadwordAs` (bank ids) with the taught
// gloss, and gets the id v-<word>-<pos>.
// Left out and listed apart: a second sense with the SAME part of speech as a taught word ("bank" river next to the taught
// "bank" money: headword + pos must be unique, so it needs the owner's decision), and a row that repeats a variant of an
// earlier row ("a, an" then "an"). Pure. Used by scripts/bonus-todo.ts.
import { BONUS_LEVELS, type BonusLevel } from "@/lib/bonus/config";
import { compatiblePos } from "./match";

export type MissingRow = { word: string; variants?: string[]; pos: string[]; note?: string };
export type MissingList = { byLevel: Partial<Record<string, MissingRow[]>> };
export type TodoSource = { id: string; word: string; pos: string; th: string; forms?: Record<string, string> };

export type TodoEntry = {
  word: string;
  pos: string;
  /** The row's other parts of speech: the entry stays ONE entry with `pos` (docs/CONTENT_SCHEMA.md "ชุดคำเสริม"). */
  otherPos?: string[];
  variants?: string[];
  /** Oxford's note on the sense ("river"), when the list prints one. */
  note?: string;
  level: BonusLevel;
  /** The id to give the entry: v-<word>, or v-<word>-<pos> when the headword already has an entry. */
  id: string;
  /** Bank ids with the same headword (another part of speech): decision B. Several are joined with ", ". */
  sameHeadwordAs?: string;
  /** The gloss of each `sameHeadwordAs` entry: the new gloss must differ (gloss-unique). */
  taughtTh?: Record<string, string>;
  /** An entry of the decks or an earlier row of this list with the same headword (another part of speech). */
  sameHeadwordInDecks?: string;
};
export type LevelCount = { rows: number; coveredByForm: number; inDecks: number; sameHeadwordAndPos: number; duplicates: number; todo: number; sameHeadword: number };
export type TodoResult = {
  todo: Record<BonusLevel, TodoEntry[]>;
  coveredByForm: { word: string; level: BonusLevel; formOf: string }[];
  inDecks: { word: string; level: BonusLevel; id: string }[];
  sameHeadwordAndPos: { word: string; pos: string; level: BonusLevel; note?: string; taught: string }[];
  duplicates: { word: string; level: BonusLevel; of: string }[];
  counts: Record<BonusLevel, LevelCount>;
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const NOT_FORMS = new Set(["pattern", "gradable"]);
const formValues = (forms: Record<string, string> = {}) =>
  Object.entries(forms).filter(([k]) => !NOT_FORMS.has(k)).flatMap(([, v]) => v.split("/")).map((v) => v.trim().toLowerCase()).filter(Boolean);

/** `bank`: the course entries (no bonus deck); `decks`: the entries already in the bonus decks. */
export function bonusTodo(missing: MissingList, bank: readonly TodoSource[], decks: readonly TodoSource[]): TodoResult {
  const bankForms = new Map<string, string>();
  // a form equal to its own headword (run: past participle run) says nothing about another part of speech
  for (const v of bank) for (const f of formValues(v.forms)) if (f !== v.word.toLowerCase() && !bankForms.has(f)) bankForms.set(f, v.id);
  const bankHeads = new Map<string, TodoSource[]>();
  for (const v of bank) bankHeads.set(v.word.toLowerCase(), [...(bankHeads.get(v.word.toLowerCase()) ?? []), v]);
  const newHeads = new Map<string, string>(); // headword -> first deck or work-list id
  for (const v of decks) if (!newHeads.has(v.word.toLowerCase())) newHeads.set(v.word.toLowerCase(), v.id);
  const listed = new Map<string, string>(); // head + pos of a work-list row (variants included) -> its id

  const result: TodoResult = {
    todo: { A1: [], A2: [], B1: [], B2: [] }, coveredByForm: [], inDecks: [], sameHeadwordAndPos: [], duplicates: [],
    counts: Object.fromEntries(BONUS_LEVELS.map((l) => [l, { rows: 0, coveredByForm: 0, inDecks: 0, sameHeadwordAndPos: 0, duplicates: 0, todo: 0, sameHeadword: 0 }])) as Record<BonusLevel, LevelCount>,
  };
  for (const level of BONUS_LEVELS) {
    const count = result.counts[level];
    for (const row of missing.byLevel[level] ?? []) {
      count.rows++;
      const heads = [row.word, ...(row.variants ?? [])].map((w) => w.toLowerCase());
      const key = row.word.toLowerCase();
      const formOf = heads.map((h) => bankForms.get(h)).find(Boolean);
      if (formOf) {
        result.coveredByForm.push({ word: row.word, level, formOf });
        count.coveredByForm++;
        continue;
      }
      const deck = decks.find((d) => heads.includes(d.word.toLowerCase()) && compatiblePos(d.pos).some((p) => row.pos.includes(p)));
      if (deck) {
        result.inDecks.push({ word: row.word, level, id: deck.id });
        count.inDecks++;
        // the written entry also covers its variants: a later row "an" repeats `v-a` and is not work left
        for (const h of heads) for (const p of row.pos) if (!listed.has(`${h}\u0000${p}`)) listed.set(`${h}\u0000${p}`, deck.id);
        continue;
      }
      const same = bankHeads.get(key) ?? [];
      const taken = (p: string) => same.find((v) => compatiblePos(v.pos).includes(p));
      const free = row.pos.filter((p) => !taken(p));
      if (free.length === 0) {
        result.sameHeadwordAndPos.push({ word: row.word, pos: row.pos[0], level, ...(row.note ? { note: row.note } : {}), taught: taken(row.pos[0])!.id });
        count.sameHeadwordAndPos++;
        continue;
      }
      const [pos, ...otherPos] = free;
      const dup = listed.get(`${key}\u0000${pos}`);
      if (dup) {
        result.duplicates.push({ word: row.word, level, of: dup });
        count.duplicates++;
        continue;
      }
      const earlier = newHeads.get(key);
      const id = same.length || earlier ? `v-${slug(row.word)}-${slug(pos)}` : `v-${slug(row.word)}`;
      if (!earlier) newHeads.set(key, id);
      for (const h of heads) if (!listed.has(`${h}\u0000${pos}`)) listed.set(`${h}\u0000${pos}`, id); // the entry holds `pos` only
      result.todo[level].push({
        word: row.word, pos,
        ...(otherPos.length ? { otherPos } : {}),
        ...(row.variants?.length ? { variants: row.variants } : {}),
        ...(row.note ? { note: row.note } : {}),
        level, id,
        ...(same.length ? { sameHeadwordAs: same.map((v) => v.id).join(", "), taughtTh: Object.fromEntries(same.map((v) => [v.id, v.th])) } : {}),
        ...(earlier ? { sameHeadwordInDecks: earlier } : {}),
      });
      count.todo++;
      if (same.length) count.sameHeadword++;
    }
  }
  return result;
}
