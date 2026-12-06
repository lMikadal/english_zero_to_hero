// Matching rules bank entry <-> Oxford 3000 row (docs/VOCABULARY.md section 4). Pure. Used by scripts/oxford-levels.ts.
// 1. Same headword (case-insensitive; a variant on the same line counts: "a, an") with a compatible part of speech.
// 2. The level is the level of the row(s) with the bank entry's part of speech, so "close" (verb) is A1 and "close"
//    (adjective) A2. Two senses of ONE part of speech at different levels ("bank" money A1 / river B1) are ambiguous and
//    need a chosen level per bank id.
// 3. Only when the exact spelling finds nothing: the other UK/US spelling (forms, the spelling table) and -ise -> -ize
//    (Oxford prints organize, realize, apologize; the bank is British -ise).
//    Then, still only when nothing else matched: the same letters without hyphens and spaces (wifi -> Wi-Fi).
// 4. A multi-word bank entry (phrasal verb, "check in") matches only a multi-word Oxford headword ("ice cream").
import { otherSpelling } from "@/lib/answers/spelling";
import type { OxfordLevel, OxfordRow } from "./parse-list";

const COMPATIBLE: Record<string, readonly string[]> = {
  determiner: ["determiner", "indefinite article", "definite article"],
};
export const compatiblePos = (bankPos: string): string[] => [...(COMPATIBLE[bankPos] ?? [bankPos])];

export type OxfordIndex = Map<string, OxfordRow[]>;
/** Index key for the hyphen/space-blind fallback; the "~" keeps it apart from real headwords. */
const compact = (w: string) => `~${w.toLowerCase().replace(/[-\s]/g, "")}`;

export function buildOxfordIndex(rows: readonly OxfordRow[]): OxfordIndex {
  const index: OxfordIndex = new Map();
  const add = (k: string, row: OxfordRow) => index.set(k, [...(index.get(k) ?? []), row]);
  for (const row of rows) {
    for (const w of [row.word, ...(row.variants ?? [])]) {
      add(w.toLowerCase(), row);
      add(compact(w), row);
    }
  }
  return index;
}

/**
 * Per-bank-id decisions a person made where the rules above cannot decide (src/lib/oxford/decisions.ts):
 * senseLevel: the level of the sense the bank entry teaches when one part of speech sits at two levels (bank: money A1);
 * otherPos: the Oxford part of speech of the SAME word and sense that Oxford labels differently (other: det. vs adj./pron.);
 * lemma: the Oxford headword of an inflected bank headword (these -> this, socks -> sock).
 */
export type MatchDecisions = {
  senseLevel?: Readonly<Record<string, OxfordLevel>>;
  otherPos?: Readonly<Record<string, string>>;
  lemma?: Readonly<Record<string, string>>;
};

export type BankItemLike = { id: string; word: string; pos: string; forms?: Record<string, string> };

export type MatchResult =
  | { kind: "in-list"; level: OxfordLevel; rows: OxfordRow[]; spelling?: string }
  | { kind: "ambiguous"; levels: OxfordLevel[]; rows: OxfordRow[] }
  | { kind: "not-in-list"; reason: "absent" | "phrase" }
  | { kind: "not-in-list"; reason: "pos"; listed: { level: OxfordLevel; pos: string[] }[] };

const LEVEL_ORDER: readonly OxfordLevel[] = ["A1", "A2", "B1", "B2"];

function otherSpellings(item: BankItemLike, word: string): string[] {
  const out = [item.forms?.usSpelling, item.forms?.ukSpelling, otherSpelling(word), word.replace(/is(e|ed|es|ing)$/, "iz$1"), word.replace(/isation(s?)$/, "ization$1")];
  return [...new Set(out.filter((x): x is string => !!x && x.toLowerCase() !== word).map((x) => x.toLowerCase())), compact(word)];
}

export function matchBankItem(item: BankItemLike, index: OxfordIndex, decisions: MatchDecisions = {}): MatchResult {
  const forcedPos = decisions.otherPos?.[item.id];
  const pos = forcedPos ? [forcedPos] : compatiblePos(item.pos);
  const lemma = decisions.lemma?.[item.id]?.toLowerCase();
  const word = lemma ?? item.word.toLowerCase();
  const withPos = (w: string) => (index.get(w) ?? []).filter((r) => r.pos.some((p) => pos.includes(p)));

  let spelling: string | undefined = lemma;
  let hits = withPos(word);
  if (hits.length === 0) {
    for (const other of otherSpellings(item, word)) {
      if (withPos(other).length > 0) {
        hits = withPos(other);
        spelling = other.startsWith("~") ? hits[0].word.toLowerCase() : other;
        break;
      }
    }
  }
  if (hits.length === 0 && (forcedPos || lemma)) throw new Error(`${item.id}: the decision (${forcedPos ? `pos ${forcedPos}` : `lemma ${lemma}`}) matches no Oxford row`);
  if (hits.length === 0) {
    const any = index.get(word) ?? [];
    if (any.length > 0) return { kind: "not-in-list", reason: "pos", listed: any.map((r) => ({ level: r.level, pos: r.pos })) };
    return { kind: "not-in-list", reason: /\s/.test(word) ? "phrase" : "absent" };
  }
  const levels = LEVEL_ORDER.filter((l) => hits.some((r) => r.level === l));
  const pick = decisions.senseLevel?.[item.id];
  if (levels.length > 1) {
    if (pick === undefined) return { kind: "ambiguous", levels, rows: hits };
    if (!levels.includes(pick)) throw new Error(`${item.id}: chosen level ${pick} is not one of ${levels.join(", ")}`);
    return { kind: "in-list", level: pick, rows: hits.filter((r) => r.level === pick), ...(spelling ? { spelling } : {}) };
  }
  return { kind: "in-list", level: levels[0], rows: hits, ...(spelling ? { spelling } : {}) };
}
