// The word bank (/words, docs/VOCABULARY.md 5): one compact row per vocab entry, its status for the learner, the levels
// to filter by and the Oxford 3000 count. Pure and client-safe: the list is filtered in the browser.
import type { WordStatus } from "@/lib/progress/vocab";
import { VOCAB_LEVELS } from "@/lib/content/schema";

/** The three states the learner sees. Derived from the progress formula (wordStatus, docs/PROGRESS.md 2) by bankStatus. */
export const WORD_BANK_STATUSES = ["not_started", "learning", "known"] as const;
export type WordBankStatus = (typeof WORD_BANK_STATUSES)[number];

export const STATUS_LABEL_TH: Readonly<Record<WordBankStatus, string>> = {
  not_started: "ยังไม่เรียน",
  learning: "กำลังเรียน",
  known: "จำได้แล้ว",
};

/**
 * No card = not started; "known" (รู้จริง on /progress: both directions stable >= 21 days and last recalled) = known;
 * anything in between (learning, remembered) = learning. No second definition of maturity: it is wordStatus's.
 */
export function bankStatus(s: WordStatus): WordBankStatus {
  if (s === "not_started" || s === "known") return s;
  return "learning";
}

/** One row of the list. `pos` is set only when another entry shares the headword (the same rule as the cards). */
export type WordBankEntry = {
  id: string;
  word: string;
  pos: string | null;
  th: string;
  list: "3000" | "5000" | "none";
  level: string;
  topics: readonly string[];
  status: WordBankStatus;
};

/** The level key of a word outside the Oxford lists (list "none"): the same key as the progress page's OUTSIDE_OXFORD. */
export const OUTSIDE_LEVEL = "outside";

export const levelKey = (w: Pick<WordBankEntry, "list" | "level">): string => (w.list === "none" ? OUTSIDE_LEVEL : w.level);
export const levelLabel = (key: string): string => (key === OUTSIDE_LEVEL ? "นอก Oxford 3000" : key);

const LEVEL_ORDER: readonly string[] = [...VOCAB_LEVELS, OUTSIDE_LEVEL];
export const isLevelKey = (key: string): boolean => LEVEL_ORDER.includes(key);

/** The level keys present in the bank, lowest first, outside-Oxford last. */
export function levelOptions(entries: readonly Pick<WordBankEntry, "list" | "level">[]): string[] {
  const present = new Set(entries.map(levelKey));
  return LEVEL_ORDER.filter((k) => present.has(k));
}

export type LevelCount = { level: string; met: number; total: number };
export type Oxford3000Summary = { met: number; total: number; byLevel: LevelCount[] };

/** Words of the Oxford 3000 list in the app (course and bonus decks): how many the learner has met (any card), overall and per level. */
export function oxford3000Summary(entries: readonly Pick<WordBankEntry, "list" | "level" | "status">[]): Oxford3000Summary {
  const per = new Map<string, LevelCount>();
  let met = 0;
  let total = 0;
  for (const e of entries) {
    if (e.list !== "3000") continue;
    const row = per.get(e.level) ?? { level: e.level, met: 0, total: 0 };
    per.set(e.level, row);
    row.total += 1;
    total += 1;
    if (e.status !== "not_started") {
      row.met += 1;
      met += 1;
    }
  }
  return { met, total, byLevel: LEVEL_ORDER.flatMap((k) => per.get(k) ?? []) };
}

/** List order: the word alphabetically ignoring case, then the id (so "ring" noun and verb always sit in the same order). */
export function compareWords(a: Pick<WordBankEntry, "id" | "word">, b: Pick<WordBankEntry, "id" | "word">): number {
  const w = a.word.toLowerCase().localeCompare(b.word.toLowerCase(), "en");
  if (w !== 0) return w;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
