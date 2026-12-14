// This month's AI spend for /settings (docs/plans/ai-plan.md 3.13, docs/plans/login-plan.md G). SERVER ONLY (reads the
// database; read-only). The month and the sum are exactly those of the cap (budget.ts: the household month in the owner's
// zone, every row of every learner and feature counted at its recorded cost), so the page and the cap agree to the
// micro-dollar. WHO SEES WHAT is decided here, from the viewer's owner flag as the server read it from the session:
// - the owner: the household (the cap's sum) and one line per learner account, the rows of removed learners together;
// - any other learner: their own rows only, and of the cap only whether one is set and whether the household reached it.
//   That view is built from queries filtered to the viewer's id; the only other figure read is the household's sum, for
//   the yes/no of the cap, and it is never returned (spend-summary.int.test.ts, settings page.int.test.ts). Unfinished rows
// (the in-flight marker of a feature route, or one that never came back) count at the maximum cost they were written
// with, as the cap counts them: the shown spend may be above the invoice, never below what the app recorded.
import { and, eq, gte, lt, ne, sql, type SQL } from "drizzle-orm";
import { aiCalls, user, type AiFeature } from "@/db/schema";
import type { DbOrTx } from "@/db/types";
import { capMicroUsd, checkBudget, householdTimeZone, monthBounds, monthSpendMicroUsd } from "./budget";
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
  /** [start, end) of the household month (the owner's zone) */
  start: Date;
  end: Date;
  /** the sum of these rows: the owner's view = the cap's month sum (monthSpendMicroUsd), another learner's = their own */
  totalMicroUsd: number;
  writing: FeatureSpend;
  conversation: FeatureSpend;
  /** the model eval (scripts/ai-eval.ts) when it recorded into this database */
  eval: FeatureSpend;
};

/** One line of the owner's per-learner list: this month's writing and conversation rows (the eval has its own line). */
export type LearnerSpend = {
  /** the owner first, then the other learner accounts by name, then one group for every removed learner's rows */
  kind: "owner" | "learner" | "removed";
  /** the login name; "" for the removed group (the name went with the account) and for an account without one */
  name: string;
  costMicroUsd: number;
  writingCalls: number;
  conversationCalls: number;
};

/** The owner's view: the household. */
export type HouseholdSpendSummary = {
  view: "household";
  thisMonth: MonthSpend;
  lastMonth: MonthSpend;
  /** null = no app cap (AI_MONTHLY_CAP_USD empty) */
  capMicroUsd: number | null;
  /** cap minus this month's spend, never below 0; null without a cap */
  leftMicroUsd: number | null;
  /** the same rule as the cap check: spend at or above the cap */
  capReached: boolean;
  /** the household has any ai_calls row at all, in any month */
  hasAnyCalls: boolean;
  /** every learner account (the owner first), then the removed learners' rows of this month when there are any */
  learners: LearnerSpend[];
};

/** Any other learner's view: their own rows; of the shared cap only whether it is set and reached. */
export type LearnerSpendSummary = {
  view: "learner";
  /** this learner's rows only, in the household month */
  thisMonth: MonthSpend;
  lastMonth: MonthSpend;
  capSet: boolean;
  /** the HOUSEHOLD is at or above the cap (the learner's calls are refused too) */
  capReached: boolean;
  /** this learner has any ai_calls row at all, in any month */
  hasAnyCalls: boolean;
};

export type AiSpendSummary = HouseholdSpendSummary | LearnerSpendSummary;

/** Who is looking: the signed-in learner as the server knows them (never anything the client sent). */
export type SpendViewer = { id: string; isOwner: boolean };

const FEATURES: readonly AiFeature[] = ["writing", "conversation", "eval"];
const empty = (): FeatureSpend => ({ costMicroUsd: 0, calls: 0, failedCalls: 0, unfinishedCalls: 0 });

/** The month's rows of everyone (userId null) or of one learner. */
async function monthSpend(db: DbOrTx, userId: string | null, start: Date, end: Date): Promise<MonthSpend> {
  const inMonth: SQL[] = [gte(aiCalls.createdAt, start), lt(aiCalls.createdAt, end)];
  if (userId !== null) inMonth.push(eq(aiCalls.userId, userId));
  const rows = await db
    .select({
      feature: aiCalls.feature,
      cost: sql<string>`coalesce(sum(${aiCalls.costMicroUsd}), 0)`,
      calls: sql<number>`count(*)::int`,
      failed: sql<number>`(count(*) filter (where ${aiCalls.outcome} <> 'ok' and ${aiCalls.finishedAt} is not null))::int`,
      unfinished: sql<number>`(count(*) filter (where ${aiCalls.finishedAt} is null))::int`,
    })
    .from(aiCalls)
    // everyone: the same filter as monthSpendMicroUsd (budget.ts)
    .where(and(...inMonth))
    .groupBy(aiCalls.feature);
  const byFeature = { writing: empty(), conversation: empty(), eval: empty() };
  for (const r of rows) {
    byFeature[r.feature] = { costMicroUsd: Number(r.cost), calls: Number(r.calls), failedCalls: Number(r.failed), unfinishedCalls: Number(r.unfinished) };
  }
  const sum = (k: keyof FeatureSpend) => FEATURES.reduce((n, f) => n + byFeature[f][k], 0);
  return { start, end, totalMicroUsd: sum("costMicroUsd"), calls: sum("calls"), failedCalls: sum("failedCalls"), unfinishedCalls: sum("unfinishedCalls"), ...byFeature };
}

/** The owner's list: every account, then the removed learners' rows (user_id NULL) of the month when there are any. */
async function learnerLines(db: DbOrTx, start: Date, end: Date): Promise<LearnerSpend[]> {
  const [accounts, sums] = await Promise.all([
    db.select({ id: user.id, name: user.loginName, isOwner: user.isOwner }).from(user),
    db
      .select({
        userId: aiCalls.userId,
        cost: sql<string>`coalesce(sum(${aiCalls.costMicroUsd}), 0)`,
        writing: sql<number>`(count(*) filter (where ${aiCalls.feature} = 'writing'))::int`,
        conversation: sql<number>`(count(*) filter (where ${aiCalls.feature} = 'conversation'))::int`,
      })
      .from(aiCalls)
      .where(and(gte(aiCalls.createdAt, start), lt(aiCalls.createdAt, end), ne(aiCalls.feature, "eval")))
      .groupBy(aiCalls.userId),
  ]);
  const of = (id: string | null) => {
    const r = sums.find((x) => x.userId === id);
    return { costMicroUsd: Number(r?.cost ?? 0), writingCalls: Number(r?.writing ?? 0), conversationCalls: Number(r?.conversation ?? 0) };
  };
  const lines: LearnerSpend[] = accounts
    .map((a): LearnerSpend => ({ kind: a.isOwner ? "owner" : "learner", name: a.name ?? "", ...of(a.id) }))
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, "th") : a.kind === "owner" ? -1 : 1));
  if (sums.some((x) => x.userId === null)) lines.push({ kind: "removed", name: "", ...of(null) });
  return lines;
}

export async function getAiSpendSummary(db: DbOrTx, viewer: SpendViewer, now: Date, config: Pick<AiConfig, "monthlyCapUsd">): Promise<AiSpendSummary> {
  const zone = await householdTimeZone(db);
  const current = monthBounds(now, zone);
  const previous = monthBounds(new Date(current.start.getTime() - 1), zone);
  const cap = capMicroUsd(config);
  if (!viewer.isOwner) {
    // own rows only; the household's sum is read for the yes/no of the cap and never returned
    const [thisMonth, lastMonth, any, household] = await Promise.all([
      monthSpend(db, viewer.id, current.start, current.end),
      monthSpend(db, viewer.id, previous.start, previous.end),
      db.select({ one: sql<number>`1` }).from(aiCalls).where(eq(aiCalls.userId, viewer.id)).limit(1),
      cap === null ? Promise.resolve(0) : monthSpendMicroUsd(db, now),
    ]);
    return { view: "learner", thisMonth, lastMonth, capSet: cap !== null, capReached: checkBudget(config, household) === "cap_reached", hasAnyCalls: any.length > 0 };
  }
  const [thisMonth, lastMonth, any, learners] = await Promise.all([
    monthSpend(db, null, current.start, current.end),
    monthSpend(db, null, previous.start, previous.end),
    db.select({ one: sql<number>`1` }).from(aiCalls).limit(1),
    learnerLines(db, current.start, current.end),
  ]);
  return {
    view: "household",
    thisMonth,
    lastMonth,
    capMicroUsd: cap,
    leftMicroUsd: cap === null ? null : Math.max(0, cap - thisMonth.totalMicroUsd),
    capReached: checkBudget(config, thisMonth.totalMicroUsd) === "cap_reached",
    hasAnyCalls: any.length > 0,
    learners,
  };
}
