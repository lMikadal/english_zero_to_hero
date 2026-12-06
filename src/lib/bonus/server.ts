// Server side of the bonus decks: what /practice and /bonus show. Read only. Not client-safe (database and content).
import { listDoneDays } from "@/db/queries/practice";
import { listCards } from "@/db/queries/srs";
import type { DbOrTx } from "@/db/types";
import { getBonusDecks } from "@/lib/content/repo";
import { REVIEW_DIRECTIONS } from "@/lib/srs/contract";
import { deckStatuses, nextBatch, type BonusBatch, type BonusDeck, type DeckStatus } from "./decks";

/** Where the decks come from: the content files in production, a small fake in tests. */
export type BonusSource = { decks(): BonusDeck[] };
export const repoBonus: BonusSource = { decks: () => getBonusDecks() };

export type BonusOverview = { decks: DeckStatus[]; next: BonusBatch | null };

/** The learner's bonus words: the words that have a card in a review direction (the cards ARE the record of learning). */
export async function learnedVocabIds(db: DbOrTx, userId: string): Promise<Set<string>> {
  const dirs = new Set<string>(REVIEW_DIRECTIONS);
  return new Set((await listCards(db, userId)).filter((c) => dirs.has(c.direction)).map((c) => c.vocabId));
}

export async function getBonusOverview(db: DbOrTx, userId: string, source: BonusSource = repoBonus): Promise<BonusOverview> {
  const decks = source.decks();
  const [done, learned] = await Promise.all([listDoneDays(db, userId), learnedVocabIds(db, userId)]);
  const days = done.map((d) => d.day);
  return { decks: deckStatuses(decks, days, learned), next: nextBatch(decks, days, learned) };
}
