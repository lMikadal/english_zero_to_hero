// Server side of the word bank (/words) and the word detail page (/words/[id]). Read only: it never creates cards.
// Not client-safe (database and content). The status of a word is the progress formula's (wordStatus, docs/PROGRESS.md 2).
import { getProfile } from "@/db/queries/progress";
import { listCards, listLatestReviews } from "@/db/queries/srs";
import type { DbOrTx } from "@/db/types";
import type { BonusLevel } from "@/lib/bonus/config";
import type { BonusDeck } from "@/lib/bonus/decks";
import { allVocabEntries, getBonusDecks, getTeachingDays, vocabCardReader } from "@/lib/content/repo";
import type { VocabItem } from "@/lib/content/schema";
import { resolveTimeZone } from "@/lib/progress/dates";
import { wordStatus } from "@/lib/progress/vocab";
import { bankStatus, compareWords, levelOptions, oxford3000Summary, type Oxford3000Summary, type WordBankEntry, type WordBankStatus } from "./bank";
import { nextReview } from "./next-review";

/** Where the words come from: the content files in production, a small fake in tests. */
export type WordSource = {
  /** Every entry of the bank, bonus decks included. */
  words(): readonly VocabItem[];
  /** The entry's pos when another entry shares its headword, else null (repo sharedHeadwordPos). */
  sharedPos(v: Pick<VocabItem, "word" | "pos">): string | null;
  bonusDecks(): readonly BonusDeck[];
  /** The lesson day that teaches the word, null when no lesson does. */
  teachingDay(id: string): number | null;
};

/** The content files, read once for everything asked of this source. */
export function repoWordSource(): WordSource {
  const { sharedPos } = vocabCardReader();
  return {
    words: () => allVocabEntries(),
    sharedPos,
    bonusDecks: () => getBonusDecks(),
    teachingDay: (id) => getTeachingDays().get(id) ?? null,
  };
}

export type WordBankData = { entries: WordBankEntry[]; summary: Oxford3000Summary; levels: string[] };

function groupByVocab<T extends { vocabId: string }>(rows: readonly T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const list = m.get(r.vocabId);
    if (list) list.push(r);
    else m.set(r.vocabId, [r]);
  }
  return m;
}

export async function getWordBank(db: DbOrTx, userId: string, source: WordSource = repoWordSource()): Promise<WordBankData> {
  const [cards, reviews] = await Promise.all([listCards(db, userId), listLatestReviews(db, userId)]);
  const cardsById = groupByVocab(cards);
  const reviewsById = groupByVocab(reviews);
  const entries = source
    .words()
    .map((v): WordBankEntry => ({
      id: v.id,
      word: v.word,
      pos: source.sharedPos(v),
      th: v.th,
      list: v.oxford.list,
      level: v.oxford.level,
      topics: v.topics,
      status: bankStatus(wordStatus(cardsById.get(v.id) ?? [], reviewsById.get(v.id) ?? [])),
    }))
    .sort(compareWords);
  return { entries, summary: oxford3000Summary(entries), levels: levelOptions(entries) };
}

export type WordOrigin = { kind: "course"; day: number | null } | { kind: "bonus"; level: BonusLevel };

export type WordDetail = Pick<VocabItem, "id" | "word" | "pos" | "ipa" | "th" | "topics" | "examples"> & {
  collocations: string[];
  forms: Record<string, string>;
  list: VocabItem["oxford"]["list"];
  level: string;
  status: WordBankStatus;
  /** The earliest due of the word's cards in the learner's zone (YYYY-MM-DD); null without cards. */
  nextReview: { date: string; dueNow: boolean } | null;
  origin: WordOrigin;
};

/** One word for the learner, or null when the id is not in the bank. */
export async function getWordDetail(db: DbOrTx, userId: string, id: string, now: Date, source: WordSource = repoWordSource()): Promise<WordDetail | null> {
  const v = source.words().find((w) => w.id === id);
  if (!v) return null;
  const [cards, reviews, profile] = await Promise.all([listCards(db, userId), listLatestReviews(db, userId, id), getProfile(db, userId)]);
  const own = cards.filter((c) => c.vocabId === id);
  const deck = source.bonusDecks().find((d) => d.ids.includes(id));
  return {
    id: v.id,
    word: v.word,
    pos: v.pos,
    ipa: v.ipa,
    th: v.th,
    topics: v.topics,
    examples: v.examples,
    collocations: v.collocations ?? [],
    forms: v.forms ?? {},
    list: v.oxford.list,
    level: v.oxford.level,
    status: bankStatus(wordStatus(own, reviews.filter((r) => r.vocabId === id))),
    nextReview: nextReview(own, now, resolveTimeZone(profile.timezone)),
    origin: deck ? { kind: "bonus", level: deck.level } : { kind: "course", day: source.teachingDay(id) },
  };
}
