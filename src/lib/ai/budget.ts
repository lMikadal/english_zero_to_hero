// The optional app cap on Claude spend (docs/plans/ai-plan.md D6, 3.7; docs/plans/login-plan.md G). SERVER ONLY (reads
// the database). No AI_MONTHLY_CAP_USD = no app cap: the limit of the owner's Claude Console account is the cap. With a
// cap, a call is refused when this month's RECORDED spend (ai_calls) of the WHOLE HOUSEHOLD is already at or above it:
// every learner's rows, the rows of removed learners (user_id NULL) and the eval's. It is one account and one sum of money.
// "This month" is the calendar month in the OWNER's profile zone (the household month): every profile has the same zone
// today (Asia/Bangkok, src/lib/server/local-user.ts), and one zone keeps one month for everyone; no owner yet (or no
// profile) = Asia/Bangkok. A refused call still writes a cost-0 `ai_cap_reached` row, which the per-learner hourly limit
// of the feature routes bounds (rate-limit.ts).
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { aiCalls, profiles, user } from "@/db/schema";
import type { DbOrTx } from "@/db/types";
import { localDate, localMidnight, resolveTimeZone } from "@/lib/progress/dates";
import type { AiConfig } from "./config";

export type BudgetState = "ok" | "cap_reached";
type CapConfig = Pick<AiConfig, "monthlyCapUsd">;

/** The cap in whole micro-USD, or null for no app cap. */
export function capMicroUsd(config: CapConfig): number | null {
  return config.monthlyCapUsd === null ? null : Math.round(config.monthlyCapUsd * 1_000_000);
}

export function checkBudget(config: CapConfig, spendMicroUsd: number): BudgetState {
  const cap = capMicroUsd(config);
  return cap !== null && spendMicroUsd >= cap ? "cap_reached" : "ok";
}

/** [start, end) of the calendar month that contains `now` in `timeZone` (Asia/Bangkok when the zone is bad). */
export function monthBounds(now: Date, timeZone: string): { start: Date; end: Date } {
  const tz = resolveTimeZone(timeZone);
  const [y, m] = localDate(now, tz).split("-").map(Number);
  const first = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}-01`;
  const next = m === 12 ? first(y + 1, 1) : first(y, m + 1);
  return { start: localMidnight(first(y, m), tz), end: localMidnight(next, tz) };
}

/** The zone of the household month: the owner's profile zone ("" = the default zone: no owner or no profile yet). */
export async function householdTimeZone(db: DbOrTx): Promise<string> {
  const [row] = await db.select({ timezone: profiles.timezone }).from(profiles).innerJoin(user, eq(user.id, profiles.userId)).where(eq(user.isOwner, true));
  return row?.timezone ?? "";
}

/** Recorded spend of the whole household in the household month of `now`: every row, whoever it belonged to. */
export async function monthSpendMicroUsd(db: DbOrTx, now: Date): Promise<number> {
  const { start, end } = monthBounds(now, await householdTimeZone(db));
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${aiCalls.costMicroUsd}), 0)` })
    .from(aiCalls)
    .where(and(gte(aiCalls.createdAt, start), lt(aiCalls.createdAt, end)));
  return Number(row?.total ?? 0);
}

/**
 * The household-wide lock of the cap check (a Postgres advisory TRANSACTION lock: released at commit or rollback, never
 * held during a call). The feature routes take it, with a cap set, around "check the month sum, then write the in-flight
 * marker at the call's maximum cost" (src/lib/server/ai-call.ts), so two learners' checks never read the same sum: the
 * second sees the first one's marker. The per-learner profile lock is taken first and only this lock after it, so the
 * order is the same everywhere (no deadlock). The key is a fixed number no other code uses.
 */
export const AI_CAP_LOCK_KEY = 7_340_215_001;

export async function lockHouseholdCap(tx: DbOrTx): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${AI_CAP_LOCK_KEY}::bigint)`);
}
