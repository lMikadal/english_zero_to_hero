// The bonus-deck contract shared by the server (POST /api/bonus/learn) and the client (the learn page, the offline queue).
// Client-safe: must not import node:*, src/db or the content loader.
import { z } from "zod";
import { isoTimestamp } from "@/lib/attempts/contract";
import { VOCAB_ID_PATTERN } from "@/lib/content/schema";
import { BONUS_BATCH_SIZE, BONUS_LEVELS, type BonusLevel } from "./config";

export const API_BONUS = { learn: "/api/bonus/learn" } as const;

/**
 * "These words were learned": create their two review cards. `id` is the client's request id (the queue sends one request
 * once); the write itself is idempotent by construction (a card that exists is never touched), so a resend changes nothing.
 */
export const learnBonusRequestSchema = z.strictObject({
  id: z.uuid(),
  level: z.enum(BONUS_LEVELS),
  vocabIds: z
    .array(z.string().regex(VOCAB_ID_PATTERN))
    .min(1)
    .max(BONUS_BATCH_SIZE)
    .refine((ids) => new Set(ids).size === ids.length, { message: "duplicate vocab id" }),
  learnedAt: isoTimestamp,
});
export type LearnBonusRequest = z.infer<typeof learnBonusRequestSchema>;

/** `created` = cards really inserted now (0 on a resend); `learned` / `total` = the deck after this request. */
export type LearnBonusResponse = { level: BonusLevel; created: number; learned: number; total: number };
/** 409 `locked_deck`: the deck is not open yet. 400 `unknown_word`: a word is not in that deck. 400 `invalid_body`. */
export type LearnBonusError = "locked_deck" | "unknown_word" | "invalid_body";

/** One word on the learn page (the accent's IPA only). */
/** `pos`: only when another entry shares the headword (the taught "address" noun next to this verb); shown in Thai. */
export type BonusLearnWord = { vocabId: string; word: string; ipa: string; th: string; example: { en: string; th: string } | null; pos?: string };
