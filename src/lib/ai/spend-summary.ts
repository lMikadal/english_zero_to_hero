// This month's AI spend for /settings (docs/plans/ai-plan.md 3.13). SERVER ONLY (reads the database; read-only).
// The month and the sum are exactly those of the cap (budget.ts: the calendar month in the learner's profile zone, every
// row of every feature counted at its recorded cost), so the page and the cap agree to the micro-dollar. Unfinished rows
// (the in-flight marker of a feature route, or one that never came back) count at the maximum cost they were written
// with, as the cap counts them: the shown spend may be above the invoice, never below what the app recorded.
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { aiCalls, type AiFeature } from "@/db/schema";
import type { DbOrTx } from "@/db/types";
import { capMicroUsd, checkBudget, learnerTimeZone, monthBounds } from "./budget";
import type { AiConfig } from "./config";

export type FeatureSpend = {
  costMicroUsd: number;
  /** every row: answered, failed, refused at the cap, still running */
  calls: number;
  /** finished rows whose outcome is not `ok` (errors, refusals, the app cap) */
  failedCalls: number;
  /** rows without finished_at: running now, or a call that never came back (counted at its maximum cost) */
  unfinishedCalls: number;
};

export type MonthSpend = Omit<FeatureSpend, "costMicroUsd"> & {
  /** [start, end) of the month in the learner's zone */
  start: Date;
  end: Date;
  /** the cap's month sum (monthSpendMicroUsd) */
  totalMicroUsd: number;
  writing: FeatureSpend;
  conversation: FeatureSpend;
  /** the model eval (scripts/ai-eval.ts) when it recorded into this database */
  eval: FeatureSpend;
};

export type AiSpendSummary = {
  thisMonth: MonthSpend;
  lastMonth: MonthSpend;
  /** null = no app cap (AI_MONTHLY_CAP_USD empty) */
  capMicroUsd: number | null;
  /** cap minus this month's spend, never below 0; null without a cap */
  leftMicroUsd: number | null;
  /** the same rule as the cap check: spend at or above the cap */
  capReached: boolean;
  /** this learner has any ai_calls row at all, in any month */
  hasAnyCalls: boolean;
};

const FEATURES: readonly AiFeature[] = ["writing", "conversation", "eval"];
const empty = (): FeatureSpend => ({ costMicroUsd: 0, calls: 0, failedCalls: 0, unfinishedCalls: 0 });

async function monthSpend(db: DbOrTx, userId: string, start: Date, end: Date): Promise<MonthSpend> {
  const rows = await db
    .select({
      feature: aiCalls.feature,
      cost: sql<string>`coalesce(sum(${aiCalls.costMicroUsd}), 0)`,
      calls: sql<number>`count(*)::int`,
      failed: sql<number>`(count(*) filter (where ${aiCalls.outcome} <> 'ok' and ${aiCalls.finishedAt} is not null))::int`,
      unfinished: sql<number>`(count(*) filter (where ${aiCalls.finishedAt} is null))::int`,
    })
    .from(aiCalls)
    // the same filter as monthSpendMicroUsd (budget.ts)
    .where(and(eq(aiCalls.userId, userId), gte(aiCalls.createdAt, start), lt(aiCalls.createdAt, end)))
    .groupBy(aiCalls.feature);
  const byFeature = { writing: empty(), conversation: empty(), eval: empty() };
  for (const r of rows) {
    byFeature[r.feature] = { costMicroUsd: Number(r.cost), calls: Number(r.calls), failedCalls: Number(r.failed), unfinishedCalls: Number(r.unfinished) };
  }
  const sum = (k: keyof FeatureSpend) => FEATURES.reduce((n, f) => n + byFeature[f][k], 0);
  return { start, end, totalMicroUsd: sum("costMicroUsd"), calls: sum("calls"), failedCalls: sum("failedCalls"), unfinishedCalls: sum("unfinishedCalls"), ...byFeature };
}

export async function getAiSpendSummary(db: DbOrTx, userId: string, now: Date, config: Pick<AiConfig, "monthlyCapUsd">): Promise<AiSpendSummary> {
  const zone = await learnerTimeZone(db, userId);
  const current = monthBounds(now, zone);
  const previous = monthBounds(new Date(current.start.getTime() - 1), zone);
  const [thisMonth, lastMonth, any] = await Promise.all([
    monthSpend(db, userId, current.start, current.end),
    monthSpend(db, userId, previous.start, previous.end),
    db.select({ one: sql<number>`1` }).from(aiCalls).where(eq(aiCalls.userId, userId)).limit(1),
  ]);
  const cap = capMicroUsd(config);
  return {
    thisMonth,
    lastMonth,
    capMicroUsd: cap,
    leftMicroUsd: cap === null ? null : Math.max(0, cap - thisMonth.totalMicroUsd),
    capReached: checkBudget(config, thisMonth.totalMicroUsd) === "cap_reached",
    hasAnyCalls: any.length > 0,
  };
}
