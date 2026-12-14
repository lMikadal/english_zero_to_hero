// @vitest-environment node
// The month's AI spend shown on /settings (docs/plans/ai-plan.md 3.13): real ai_calls rows, the same month and the same
// sum as the cap (budget.ts), so the page and the cap can never disagree. Read only; nothing here calls the API.
import { sql as dsql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { aiCalls, user, type AiCallOutcome, type AiFeature } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { seedLocal } from "@/lib/server/test-helpers";
import { checkBudget, monthSpendMicroUsd } from "./budget";
import { startCall } from "./ledger";
import { getAiSpendSummary } from "./spend-summary";

const { sql, db } = connectTestDb();
let userId: string;

const NOW = new Date("2026-12-14T05:00:00.000Z"); // 14 Dec, 12:00 in Bangkok
// December in Bangkok (UTC+7) starts at 2026-11-30T17:00Z; November at 2026-10-31T17:00Z
const DEC_START = new Date("2026-11-30T17:00:00.000Z");
const NOV_START = new Date("2026-10-31T17:00:00.000Z");
const NO_CAP = { monthlyCapUsd: null };

async function insert(over: { feature?: AiFeature; outcome?: AiCallOutcome; cost?: number; at: Date; finished?: boolean; user?: string }) {
  await db.insert(aiCalls).values({
    userId: over.user ?? userId,
    feature: over.feature ?? "writing",
    model: "claude-haiku-5-5",
    inputTokens: 10,
    outputTokens: 20,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    costMicroUsd: over.cost ?? 0,
    outcome: over.outcome ?? "ok",
    createdAt: over.at,
    finishedAt: over.finished === false ? null : over.at,
  });
}

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1); // profile timezone Asia/Bangkok
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("getAiSpendSummary", () => {
  it("an empty ledger: zeros everywhere and no rows at all", async () => {
    const s = await getAiSpendSummary(db, userId, NOW, NO_CAP);
    expect(s.hasAnyCalls).toBe(false);
    for (const m of [s.thisMonth, s.lastMonth]) {
      expect(m).toMatchObject({ totalMicroUsd: 0, calls: 0, failedCalls: 0, unfinishedCalls: 0 });
      for (const f of ["writing", "conversation", "eval"] as const) expect(m[f]).toEqual({ costMicroUsd: 0, calls: 0, failedCalls: 0, unfinishedCalls: 0 });
    }
    expect(s).toMatchObject({ capMicroUsd: null, leftMicroUsd: null, capReached: false });
  });

  it("splits this month by feature: cost, calls, failed calls (finished, not ok: refusals such as ai_busy and ai_cap_reached included); eval kept apart", async () => {
    await insert({ feature: "writing", cost: 400, at: new Date("2026-12-02T03:00:00Z") });
    await insert({ feature: "writing", cost: 300, at: new Date("2026-12-03T03:00:00Z") });
    await insert({ feature: "writing", outcome: "ai_refused", cost: 250, at: new Date("2026-12-04T03:00:00Z") });
    await insert({ feature: "conversation", cost: 900, at: new Date("2026-12-05T03:00:00Z") });
    await insert({ feature: "conversation", outcome: "ai_cap_reached", cost: 0, at: new Date("2026-12-06T03:00:00Z") });
    await insert({ feature: "conversation", outcome: "ai_busy", cost: 0, at: new Date("2026-12-06T04:00:00Z") });
    await insert({ feature: "eval", cost: 30_500, at: new Date("2026-12-07T03:00:00Z") });
    const s = await getAiSpendSummary(db, userId, NOW, NO_CAP);
    expect(s.hasAnyCalls).toBe(true);
    expect(s.thisMonth.writing).toEqual({ costMicroUsd: 950, calls: 3, failedCalls: 1, unfinishedCalls: 0 });
    expect(s.thisMonth.conversation).toEqual({ costMicroUsd: 900, calls: 3, failedCalls: 2, unfinishedCalls: 0 });
    expect(s.thisMonth.eval).toEqual({ costMicroUsd: 30_500, calls: 1, failedCalls: 0, unfinishedCalls: 0 });
    expect(s.thisMonth).toMatchObject({ totalMicroUsd: 32_350, calls: 7, failedCalls: 3, unfinishedCalls: 0 });
    expect(s.lastMonth.totalMicroUsd).toBe(0);
  });

  it("month boundary in the learner's zone: the first instant of December is this month, the one before is last month; older months are in neither", async () => {
    await insert({ cost: 1, at: DEC_START });
    await insert({ cost: 20, at: new Date(DEC_START.getTime() - 1) });
    await insert({ cost: 300, at: NOV_START });
    await insert({ cost: 4_000, at: new Date(NOV_START.getTime() - 1) }); // October
    await insert({ cost: 50_000, at: new Date("2027-01-01T00:00:00Z") }); // 07:00 on 1 Jan in Bangkok: next month
    const s = await getAiSpendSummary(db, userId, NOW, NO_CAP);
    expect(s.thisMonth.totalMicroUsd).toBe(1);
    expect(s.thisMonth.calls).toBe(1);
    expect(s.lastMonth.totalMicroUsd).toBe(320);
    expect(s.lastMonth.calls).toBe(2);
    expect(s.thisMonth.start).toEqual(DEC_START);
    expect(s.lastMonth).toMatchObject({ start: NOV_START, end: DEC_START });
  });

  it("follows the profile zone like the cap does (a learner in New York)", async () => {
    await db.execute(dsql`UPDATE profiles SET timezone = 'America/New_York' WHERE user_id = ${userId}`);
    // 2026-12-01T03:00Z is still 30 Nov, 22:00 in New York
    await insert({ cost: 7, at: new Date("2026-12-01T03:00:00Z") });
    const s = await getAiSpendSummary(db, userId, NOW, NO_CAP);
    expect(s.thisMonth.totalMicroUsd).toBe(0);
    expect(s.lastMonth.totalMicroUsd).toBe(7);
    expect(s.thisMonth.totalMicroUsd).toBe(await monthSpendMicroUsd(db, userId, NOW));
  });

  it("agrees with the cap to the micro-dollar on the same rows, unfinished (pessimistic) markers included", async () => {
    await insert({ cost: 123_456, at: new Date("2026-12-02T03:00:00Z") });
    await insert({ cost: 999, outcome: "ai_timeout", at: new Date("2026-12-03T03:00:00Z") });
    await startCall(db, { userId, feature: "conversation", model: "claude-haiku-5-5", createdAt: new Date("2026-12-14T04:59:50Z"), costMicroUsd: 1_700 });
    const s = await getAiSpendSummary(db, userId, NOW, { monthlyCapUsd: 0.126155 });
    expect(s.thisMonth.totalMicroUsd).toBe(await monthSpendMicroUsd(db, userId, NOW));
    expect(s.thisMonth.totalMicroUsd).toBe(126_155);
    // the marker is a call, unfinished, not (yet) a failure
    expect(s.thisMonth.conversation).toEqual({ costMicroUsd: 1_700, calls: 1, failedCalls: 0, unfinishedCalls: 1 });
    expect(s.thisMonth.unfinishedCalls).toBe(1);
    expect(s.thisMonth.failedCalls).toBe(1);
    expect(s).toMatchObject({ capMicroUsd: 126_155, leftMicroUsd: 0, capReached: true });
    expect(checkBudget({ monthlyCapUsd: 0.126155 }, s.thisMonth.totalMicroUsd)).toBe("cap_reached");
  });

  it("cap set and not reached: what is left; one micro-dollar under the cap is not reached", async () => {
    await insert({ cost: 1_999_999, at: new Date("2026-12-02T03:00:00Z") });
    const s = await getAiSpendSummary(db, userId, NOW, { monthlyCapUsd: 2 });
    expect(s).toMatchObject({ capMicroUsd: 2_000_000, leftMicroUsd: 1, capReached: false });
    expect(checkBudget({ monthlyCapUsd: 2 }, s.thisMonth.totalMicroUsd)).toBe("ok");
  });

  it("cap overshot (a call that was in flight when the cap was hit): nothing left, never negative", async () => {
    await insert({ cost: 2_500_000, at: new Date("2026-12-02T03:00:00Z") });
    const s = await getAiSpendSummary(db, userId, NOW, { monthlyCapUsd: 2 });
    expect(s).toMatchObject({ capMicroUsd: 2_000_000, leftMicroUsd: 0, capReached: true });
  });

  it("no cap: no cap, nothing left to compute, never reached", async () => {
    await insert({ cost: 9_000_000, at: new Date("2026-12-02T03:00:00Z") });
    const s = await getAiSpendSummary(db, userId, NOW, NO_CAP);
    expect(s).toMatchObject({ capMicroUsd: null, leftMicroUsd: null, capReached: false });
  });

  it("only rows of older months: zeros for both months, but there are rows (the settings block stays)", async () => {
    await insert({ cost: 5, at: new Date("2026-08-02T03:00:00Z") });
    const s = await getAiSpendSummary(db, userId, NOW, NO_CAP);
    expect(s.hasAnyCalls).toBe(true);
    expect(s.thisMonth.totalMicroUsd).toBe(0);
    expect(s.lastMonth.totalMicroUsd).toBe(0);
  });

  it("counts only this learner's rows", async () => {
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    await insert({ user: "other", cost: 777, at: new Date("2026-12-02T03:00:00Z") });
    const s = await getAiSpendSummary(db, userId, NOW, NO_CAP);
    expect(s.hasAnyCalls).toBe(false);
    expect(s.thisMonth.totalMicroUsd).toBe(0);
  });
});
