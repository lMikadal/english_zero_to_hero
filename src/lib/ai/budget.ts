// The optional app cap on Claude spend (docs/plans/ai-plan.md D6, 3.7). SERVER ONLY (reads the database).
// No AI_MONTHLY_CAP_USD = no app cap: the limit of the owner's Claude Console account is the cap. With a cap, a call is
// refused when this month's RECORDED spend (ai_calls) is already at or above it. "This month" is the calendar month in
// the learner's profile zone, the same zone that decides the learner's "today" (src/lib/progress/dates.ts).
// Every feature counts, `eval` included: it is the same account and the same money. A refused call still writes a
// cost-0 `ai_cap_reached` row, so the rate limit of the feature routes (plan PR 5) must also bound those rows.
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { aiCalls, profiles } from "@/db/schema";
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

/** The zone that decides this learner's month: their profile zone ("" = the default zone without a profile). */
export async function learnerTimeZone(db: DbOrTx, userId: string): Promise<string> {
  const [profile] = await db.select({ timezone: profiles.timezone }).from(profiles).where(eq(profiles.userId, userId));
  return profile?.timezone ?? "";
}

/** Recorded spend of this learner in the calendar month of `now` in their profile zone (default zone without a profile). */
export async function monthSpendMicroUsd(db: DbOrTx, userId: string, now: Date): Promise<number> {
  const { start, end } = monthBounds(now, await learnerTimeZone(db, userId));
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${aiCalls.costMicroUsd}), 0)` })
    .from(aiCalls)
    .where(and(eq(aiCalls.userId, userId), gte(aiCalls.createdAt, start), lt(aiCalls.createdAt, end)));
  return Number(row?.total ?? 0);
}
