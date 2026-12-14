// The app's rate limit of the AI features (docs/plans/ai-plan.md 1 item 8, 3.7, 3.10): per learner, one AI call in
// flight across the learner-facing features (writing and conversation), and an hourly count per feature (writing 20,
// conversation 24 = 3 full conversations of 8 turns). Per learner also in a household of several (docs/plans/login-plan.md
// G): one learner's calls never use another's allowance or block another's call; only the monthly cap is shared
// (budget.ts). SERVER ONLY (reads the database). Kept in ai_calls, so it survives a restart:
// - Every attempt that reaches the budget check writes a row (calls of every outcome, ai_cap_reached refusals at cost 0),
//   and every row of the last hour counts. A request refused by this limit writes nothing, so refusals cannot feed it.
// - In flight = a row with finished_at NULL. The handler inserts it (under the profile row lock, in a short transaction)
//   before the call and fills it in after. A row left unfinished for AI_IN_FLIGHT_STALE_MS (the server crashed or the
//   final update failed) no longer blocks; it stays as an `ai_unavailable` row at the call's maximum cost (ledger.ts
//   startCall). The call itself is aborted AI_CALL_DEADLINE_MS after the instant the marker was stamped (with the lock
//   held), before its marker goes stale, so a live call is never overtaken by a second one.
import { and, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { aiCalls, type AiFeature } from "@/db/schema";
import type { DbOrTx } from "@/db/types";

export const AI_MAX_CALLS_PER_HOUR = 20;
/** The hourly count of each learner-facing feature (the eval is not rate limited: it is a script the owner runs). */
export const AI_HOURLY_LIMITS = { writing: AI_MAX_CALLS_PER_HOUR, conversation: 24 } as const satisfies Partial<Record<AiFeature, number>>;
export type LimitedFeature = keyof typeof AI_HOURLY_LIMITS;
const LIMITED_FEATURES = Object.keys(AI_HOURLY_LIMITS) as LimitedFeature[];
export const AI_IN_FLIGHT_STALE_MS = 60_000;
/** The SDK gives up after 20 s with one retry (~40 s); this deadline bounds it whatever happens. */
export const AI_CALL_DEADLINE_MS = 50_000;
const HOUR_MS = 3_600_000;

/** `feature` absent = a row of the feature being decided (the pre-PR 7 shape). */
export type CallTimes = { createdAt: Date; finishedAt: Date | null; feature?: AiFeature };
export type RateDecision = { ok: true } | { ok: false; retryAfterSeconds: number };

/**
 * `rows`: this learner's calls (any age). Every unfinished, not yet stale row blocks, whatever its feature (one call in
 * flight); the hour counts only the rows of `limits.feature` (rows without a feature count) against `limits.perHour`.
 * Pure.
 */
export function rateLimitDecision(rows: readonly CallTimes[], now: Date, limits: { feature?: AiFeature; perHour?: number } = {}): RateDecision {
  const t = now.getTime();
  const perHour = limits.perHour ?? AI_MAX_CALLS_PER_HOUR;
  let waitMs = 0;
  const inFlight = rows.filter((r) => r.finishedAt === null && t - r.createdAt.getTime() < AI_IN_FLIGHT_STALE_MS);
  for (const r of inFlight) waitMs = Math.max(waitMs, r.createdAt.getTime() + AI_IN_FLIGHT_STALE_MS - t);
  const hour = rows
    .filter((r) => !limits.feature || !r.feature || r.feature === limits.feature)
    .map((r) => r.createdAt.getTime())
    .filter((c) => t - c < HOUR_MS)
    .sort((a, b) => a - b);
  if (hour.length >= perHour) waitMs = Math.max(waitMs, hour[hour.length - perHour] + HOUR_MS - t);
  if (inFlight.length === 0 && hour.length < perHour) return { ok: true };
  return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
}

/**
 * The rows that can matter now: the last hour of this learner's calls of `feature`, plus the unfinished rows of the other
 * learner-facing features (one call in flight across them). Call it under the profile lock.
 */
export async function recentCalls(db: DbOrTx, userId: string, feature: AiFeature, now: Date): Promise<CallTimes[]> {
  const others = LIMITED_FEATURES.filter((f) => f !== feature);
  const own = eq(aiCalls.feature, feature);
  return db
    .select({ createdAt: aiCalls.createdAt, finishedAt: aiCalls.finishedAt, feature: aiCalls.feature })
    .from(aiCalls)
    .where(and(eq(aiCalls.userId, userId), gt(aiCalls.createdAt, new Date(now.getTime() - HOUR_MS)), others.length ? or(own, and(inArray(aiCalls.feature, others), isNull(aiCalls.finishedAt))) : own));
}
