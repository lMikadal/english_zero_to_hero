// The app's rate limit of the AI features (docs/plans/ai-plan.md 1 item 8, 3.7): one request in flight and 20 per hour,
// per learner and feature. SERVER ONLY (reads the database). Kept in ai_calls, so it survives a restart:
// - Every attempt that reaches the budget check writes a row (calls of every outcome, ai_cap_reached refusals at cost 0),
//   and every row of the last hour counts. A request refused by this limit writes nothing, so refusals cannot feed it.
// - In flight = a row with finished_at NULL. The handler inserts it (under the profile row lock, in a short transaction)
//   before the call and fills it in after. A row left unfinished for AI_IN_FLIGHT_STALE_MS (the server crashed or the
//   final update failed) no longer blocks; it stays as an `ai_unavailable` row at the call's maximum cost (ledger.ts
//   startCall). The call itself is aborted AI_CALL_DEADLINE_MS after the instant the marker was stamped (with the lock
//   held), before its marker goes stale, so a live call is never overtaken by a second one.
import { and, eq, gt } from "drizzle-orm";
import { aiCalls, type AiFeature } from "@/db/schema";
import type { DbOrTx } from "@/db/types";

export const AI_MAX_CALLS_PER_HOUR = 20;
export const AI_IN_FLIGHT_STALE_MS = 60_000;
/** The SDK gives up after 20 s with one retry (~40 s); this deadline bounds it whatever happens. */
export const AI_CALL_DEADLINE_MS = 50_000;
const HOUR_MS = 3_600_000;

export type CallTimes = { createdAt: Date; finishedAt: Date | null };
export type RateDecision = { ok: true } | { ok: false; retryAfterSeconds: number };

/** `rows`: the calls of this learner and feature (any age). Pure. */
export function rateLimitDecision(rows: readonly CallTimes[], now: Date): RateDecision {
  const t = now.getTime();
  let waitMs = 0;
  const inFlight = rows.filter((r) => r.finishedAt === null && t - r.createdAt.getTime() < AI_IN_FLIGHT_STALE_MS);
  for (const r of inFlight) waitMs = Math.max(waitMs, r.createdAt.getTime() + AI_IN_FLIGHT_STALE_MS - t);
  const hour = rows
    .map((r) => r.createdAt.getTime())
    .filter((c) => t - c < HOUR_MS)
    .sort((a, b) => a - b);
  if (hour.length >= AI_MAX_CALLS_PER_HOUR) waitMs = Math.max(waitMs, hour[hour.length - AI_MAX_CALLS_PER_HOUR] + HOUR_MS - t);
  if (inFlight.length === 0 && hour.length < AI_MAX_CALLS_PER_HOUR) return { ok: true };
  return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
}

/** The rows that can matter now: the last hour of this learner's calls of `feature`. Call it under the profile lock. */
export async function recentCalls(db: DbOrTx, userId: string, feature: AiFeature, now: Date): Promise<CallTimes[]> {
  return db
    .select({ createdAt: aiCalls.createdAt, finishedAt: aiCalls.finishedAt })
    .from(aiCalls)
    .where(and(eq(aiCalls.userId, userId), eq(aiCalls.feature, feature), gt(aiCalls.createdAt, new Date(now.getTime() - HOUR_MS))));
}
