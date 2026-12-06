// POST /api/bonus/learn: the learner finished the learn step of a batch of bonus words; create their review cards
// (both directions, due like the words of a lesson finished at `learnedAt`). Writes ONLY srs_cards: no progress, attempts
// or streak. Idempotent: insertMissingCards never touches a card that exists, so a resend answers created 0.
import { listDoneDays } from "@/db/queries/practice";
import { getProfile } from "@/db/queries/progress";
import { insertMissingCards, type NewCard } from "@/db/queries/srs";
import { withTransactionRetry } from "@/db/queries/tx";
import { learnBonusRequestSchema, type LearnBonusResponse } from "@/lib/bonus/contract";
import { isDeckUnlocked } from "@/lib/bonus/decks";
import { learnedVocabIds, repoBonus, type BonusSource } from "@/lib/bonus/server";
import { resolveTimeZone } from "@/lib/progress/dates";
import { REVIEW_DIRECTIONS } from "@/lib/srs/contract";
import { initialDues } from "@/lib/srs/initial";
import type { HandlerDeps, HandlerResult } from "./attempts-handler";
import { clampTimestamp, timestampFloor } from "./clamp";

/** `bonus` is a test seam: where the decks come from (default: the content files). */
export type BonusDeps = HandlerDeps & { bonus?: BonusSource };

export async function handleLearnBonus(body: unknown, { db, userId, now, bonus = repoBonus }: BonusDeps): Promise<HandlerResult<LearnBonusResponse>> {
  const parsed = learnBonusRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };
  const { level, vocabIds, learnedAt } = parsed.data;
  const deck = bonus.decks().find((d) => d.level === level)?.ids ?? [];
  const inDeck = new Set(deck);
  if (!vocabIds.every((id) => inDeck.has(id))) return { status: 400, body: { error: "unknown_word" } };

  return withTransactionRetry(db, async (tx): Promise<HandlerResult<LearnBonusResponse>> => {
    const profile = await getProfile(tx, userId);
    const done = new Set((await listDoneDays(tx, userId)).map((d) => d.day));
    if (!isDeckUnlocked(level, done)) return { status: 409, body: { error: "locked_deck" } };
    const tz = resolveTimeZone(profile.timezone);
    // the client's clock is trusted only inside [floor, now], as for a lesson completion
    const completedAt = clampTimestamp(learnedAt, now, timestampFloor(now, profile.startDate, tz));
    const dues = initialDues({ kind: "lesson", completedAt }, now, tz);
    const rows: NewCard[] = vocabIds.flatMap((vocabId) => REVIEW_DIRECTIONS.map((direction) => ({ vocabId, direction, due: dues[direction] })));
    const created = await insertMissingCards(tx, userId, rows, now);
    const learned = await learnedVocabIds(tx, userId);
    return { status: 200, body: { level, created, learned: deck.filter((id) => learned.has(id)).length, total: deck.length } };
  });
}
