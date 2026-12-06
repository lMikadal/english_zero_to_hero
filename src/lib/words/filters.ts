// The filters of /words: read from and written to the URL query (a filtered view can be linked and survives a reload),
// and applied to the list in the browser. Pure and client-safe.
import type { Topic } from "@/lib/content/schema";
import { WORD_BANK_STATUSES, isLevelKey, levelKey, type WordBankEntry, type WordBankStatus } from "./bank";
import { isTopic } from "./topics";

export type WordFilters = { level: string | null; topic: Topic | null; status: WordBankStatus | null; q: string };
export const NO_FILTERS: WordFilters = { level: null, topic: null, status: null, q: "" };

type Query = Record<string, string | string[] | undefined>;

/** One plain value, or null (missing, repeated). */
const one = (v: string | string[] | undefined): string | null => (typeof v === "string" ? v : null);
const isStatus = (s: string): s is WordBankStatus => (WORD_BANK_STATUSES as readonly string[]).includes(s);

/** Unknown or repeated values are ignored: a bad link shows more words, never an empty list for no reason. */
export function parseWordFilters(query: Query): WordFilters {
  const level = one(query.level);
  const topic = one(query.topic);
  const status = one(query.status);
  return {
    level: level !== null && isLevelKey(level) ? level : null,
    topic: topic !== null && isTopic(topic) ? topic : null,
    status: status !== null && isStatus(status) ? status : null,
    q: (one(query.q) ?? "").trim(),
  };
}

/** The filters of a location.search string ("?level=A1&q=bed"); the same rules as parseWordFilters. */
export function filtersFromSearch(search: string): WordFilters {
  const params = new URLSearchParams(search);
  const query: Query = {};
  for (const key of new Set(params.keys())) {
    const all = params.getAll(key);
    query[key] = all.length === 1 ? all[0] : all;
  }
  return parseWordFilters(query);
}

/** "?level=A1&topic=home&status=known&q=bed" with only the filters that are set; "" when none are. */
export function filtersQuery(f: WordFilters): string {
  const p = new URLSearchParams();
  if (f.level) p.set("level", f.level);
  if (f.topic) p.set("topic", f.topic);
  if (f.status) p.set("status", f.status);
  const q = f.q.trim();
  if (q) p.set("q", q);
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** The entries that pass every filter, in the given order. Search: part of the English word (any case) or of the Thai. */
export function filterWords<T extends WordBankEntry>(entries: readonly T[], f: WordFilters): T[] {
  const q = f.q.trim().toLowerCase();
  return entries.filter(
    (e) =>
      (f.level === null || levelKey(e) === f.level) &&
      (f.topic === null || e.topics.includes(f.topic)) &&
      (f.status === null || e.status === f.status) &&
      (q === "" || e.word.toLowerCase().includes(q) || e.th.includes(q)),
  );
}
