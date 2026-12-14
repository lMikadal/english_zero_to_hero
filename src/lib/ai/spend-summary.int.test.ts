// @vitest-environment node
// The month's AI spend shown on /settings (docs/plans/ai-plan.md 3.13, docs/plans/login-plan.md G): real ai_calls rows,
// the same month and the same sum as the cap (budget.ts: the household's month), so the page and the cap can never
// disagree. The owner sees the household and each learner; any other learner sees their own rows only. Read only.
import { eq, sql as dsql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { aiCalls, profiles, user, type AiCallOutcome, type AiFeature } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { checkBudget, monthSpendMicroUsd } from "./budget";
import { startCall } from "./ledger";
import { getAiSpendSummary, type HouseholdSpendSummary, type LearnerSpendSummary } from "./spend-summary";

const { sql, db } = connectTestDb();

const NOW = new Date("2026-12-14T05:00:00.000Z"); // 14 Dec, 12:00 in Bangkok
// December in Bangkok (UTC+7) starts at 2026-11-30T17:00Z; November at 2026-10-31T17:00Z
const DEC_START = new Date("2026-11-30T17:00:00.000Z");
const NOV_START = new Date("2026-10-31T17:00:00.000Z");
const NO_CAP = { monthlyCapUsd: null };
const OWNER = { id: "local", isOwner: true };
const PLOY = { id: "ploy", isOwner: false };

/** A learner account as the account commands leave it: a login name (and key), a profile in Asia/Bangkok. */
async function learner(id: string, name: string, owner = false) {
  await db.insert(user).values({ id, name: "Learner", email: id === "local" ? "local@local.invalid" : null, loginName: name, loginKey: name.toLowerCase(), isOwner: owner });
  await db.insert(profiles).values({ userId: id, startDate: "2026-11-25", timezone: "Asia/Bangkok" });
}

async function insert(over: { feature?: AiFeature; outcome?: AiCallOutcome; cost?: number; at?: Date; finished?: boolean; user?: string | null }) {
  const at = over.at ?? new Date("2026-12-02T03:00:00Z");
  await db.insert(aiCalls).values({
    userId: over.user === undefined ? "local" : over.user,
    feature: over.feature ?? "writing",
    model: "claude-haiku-5-5",
    inputTokens: 10,
    outputTokens: 20,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    costMicroUsd: over.cost ?? 0,
    outcome: over.outcome ?? "ok",
    createdAt: at,
    finishedAt: over.finished === false ? null : at,
  });
}

const household = async (config: { monthlyCapUsd: number | null } = NO_CAP) => {
  const s = await getAiSpendSummary(db, OWNER, NOW, config);
  if (s.view !== "household") throw new Error("the owner must get the household view");
  return s as HouseholdSpendSummary;
};
const own = async (config: { monthlyCapUsd: number | null } = NO_CAP) => {
  const s = await getAiSpendSummary(db, PLOY, NOW, config);
  if (s.view !== "learner") throw new Error("a learner who is not the owner must get their own view");
  return s as LearnerSpendSummary;
};

beforeEach(async () => {
  await cleanDatabase(sql);
  await learner("local", "Pim", true);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("getAiSpendSummary: the owner (the household)", () => {
  it("an empty ledger: zeros everywhere, no rows at all, and the owner as the only learner", async () => {
    const s = await household();
    expect(s.hasAnyCalls).toBe(false);
    for (const m of [s.thisMonth, s.lastMonth]) {
      expect(m).toMatchObject({ totalMicroUsd: 0, calls: 0, failedCalls: 0, unfinishedCalls: 0 });
      for (const f of ["writing", "conversation", "eval"] as const) expect(m[f]).toEqual({ costMicroUsd: 0, calls: 0, failedCalls: 0, unfinishedCalls: 0 });
    }
    expect(s).toMatchObject({ capMicroUsd: null, leftMicroUsd: null, capReached: false });
    expect(s.learners).toEqual([{ kind: "owner", name: "Pim", costMicroUsd: 0, writingCalls: 0, conversationCalls: 0 }]);
  });

  it("splits this month by feature: cost, calls, failed calls (finished, not ok: refusals such as ai_busy and ai_cap_reached included); eval kept apart", async () => {
    await insert({ feature: "writing", cost: 400, at: new Date("2026-12-02T03:00:00Z") });
    await insert({ feature: "writing", cost: 300, at: new Date("2026-12-03T03:00:00Z") });
    await insert({ feature: "writing", outcome: "ai_refused", cost: 250, at: new Date("2026-12-04T03:00:00Z") });
    await insert({ feature: "conversation", cost: 900, at: new Date("2026-12-05T03:00:00Z") });
    await insert({ feature: "conversation", outcome: "ai_cap_reached", cost: 0, at: new Date("2026-12-06T03:00:00Z") });
    await insert({ feature: "conversation", outcome: "ai_busy", cost: 0, at: new Date("2026-12-06T04:00:00Z") });
    await insert({ feature: "eval", cost: 30_500, at: new Date("2026-12-07T03:00:00Z") });
    const s = await household();
    expect(s.hasAnyCalls).toBe(true);
    expect(s.thisMonth.writing).toEqual({ costMicroUsd: 950, calls: 3, failedCalls: 1, unfinishedCalls: 0 });
    expect(s.thisMonth.conversation).toEqual({ costMicroUsd: 900, calls: 3, failedCalls: 2, unfinishedCalls: 0 });
    expect(s.thisMonth.eval).toEqual({ costMicroUsd: 30_500, calls: 1, failedCalls: 0, unfinishedCalls: 0 });
    expect(s.thisMonth).toMatchObject({ totalMicroUsd: 32_350, calls: 7, failedCalls: 3, unfinishedCalls: 0 });
    expect(s.lastMonth.totalMicroUsd).toBe(0);
    // the owner's line: writing and conversation only (the eval has its own line on the page)
    expect(s.learners).toEqual([{ kind: "owner", name: "Pim", costMicroUsd: 1_850, writingCalls: 3, conversationCalls: 3 }]);
  });

  it("month boundary in the household zone: the first instant of December is this month, the one before is last month; older months are in neither", async () => {
    await insert({ cost: 1, at: DEC_START });
    await insert({ cost: 20, at: new Date(DEC_START.getTime() - 1) });
    await insert({ cost: 300, at: NOV_START });
    await insert({ cost: 4_000, at: new Date(NOV_START.getTime() - 1) }); // October
    await insert({ cost: 50_000, at: new Date("2027-01-01T00:00:00Z") }); // 07:00 on 1 Jan in Bangkok: next month
    const s = await household();
    expect(s.thisMonth.totalMicroUsd).toBe(1);
    expect(s.thisMonth.calls).toBe(1);
    expect(s.lastMonth.totalMicroUsd).toBe(320);
    expect(s.lastMonth.calls).toBe(2);
    expect(s.thisMonth.start).toEqual(DEC_START);
    expect(s.lastMonth).toMatchObject({ start: NOV_START, end: DEC_START });
    expect(s.learners[0].costMicroUsd).toBe(1);
  });

  it("follows the owner's profile zone like the cap does (an owner in New York), for every learner's rows", async () => {
    await learner("ploy", "Ploy");
    await db.execute(dsql`UPDATE profiles SET timezone = 'America/New_York' WHERE user_id = 'local'`);
    // 2026-12-01T03:00Z is still 30 Nov, 22:00 in New York (and already 1 Dec in Ploy's Bangkok)
    await insert({ user: "ploy", cost: 7, at: new Date("2026-12-01T03:00:00Z") });
    const s = await household();
    expect(s.thisMonth.totalMicroUsd).toBe(0);
    expect(s.lastMonth.totalMicroUsd).toBe(7);
    expect(s.thisMonth.totalMicroUsd).toBe(await monthSpendMicroUsd(db, NOW));
    // Ploy's own view uses the same household month
    expect((await own()).lastMonth.totalMicroUsd).toBe(7);
    expect((await own()).thisMonth.totalMicroUsd).toBe(0);
  });

  it("agrees with the cap to the micro-dollar on the same rows: every learner, removed learners, the eval, unfinished (pessimistic) markers", async () => {
    await learner("ploy", "Ploy");
    await insert({ cost: 123_456 });
    await insert({ cost: 999, outcome: "ai_timeout", at: new Date("2026-12-03T03:00:00Z") });
    await insert({ user: "ploy", cost: 2_000 });
    await insert({ user: null, cost: 300 });
    await insert({ feature: "eval", cost: 100 });
    await startCall(db, { userId: "ploy", feature: "conversation", model: "claude-haiku-5-5", createdAt: new Date("2026-12-14T04:59:50Z"), costMicroUsd: 1_700 });
    const s = await household({ monthlyCapUsd: 0.128555 });
    expect(s.thisMonth.totalMicroUsd).toBe(await monthSpendMicroUsd(db, NOW));
    expect(s.thisMonth.totalMicroUsd).toBe(128_555);
    // the marker is a call, unfinished, not (yet) a failure
    expect(s.thisMonth.conversation).toEqual({ costMicroUsd: 1_700, calls: 1, failedCalls: 0, unfinishedCalls: 1 });
    expect(s.thisMonth.unfinishedCalls).toBe(1);
    expect(s.thisMonth.failedCalls).toBe(1);
    expect(s).toMatchObject({ capMicroUsd: 128_555, leftMicroUsd: 0, capReached: true });
    expect(checkBudget({ monthlyCapUsd: 0.128555 }, s.thisMonth.totalMicroUsd)).toBe("cap_reached");
  });

  it("one line per learner: the owner first, the others by name, then the rows of removed learners together; the lines and the eval add up to the total", async () => {
    await learner("ploy", "Ploy");
    await learner("ann", "Ann");
    await insert({ cost: 1_000, feature: "writing" });
    await insert({ cost: 2_000, feature: "conversation" });
    await insert({ user: "ploy", cost: 30_000, feature: "conversation" });
    await insert({ user: "ploy", cost: 40_000, feature: "conversation", outcome: "ai_truncated" });
    await insert({ user: "ploy", cost: 9_999_999, at: new Date(DEC_START.getTime() - 1) }); // last month: not in the lines
    await db.insert(user).values({ id: "gone", name: "Learner", loginName: "Gone", loginKey: "gone" });
    await insert({ user: "gone", cost: 500, feature: "writing" });
    await insert({ user: "gone", cost: 600, feature: "writing" });
    await db.delete(user).where(eq(user.id, "gone"));
    await insert({ feature: "eval", cost: 7 });
    const s = await household();
    expect(s.learners).toEqual([
      { kind: "owner", name: "Pim", costMicroUsd: 3_000, writingCalls: 1, conversationCalls: 1 },
      { kind: "learner", name: "Ann", costMicroUsd: 0, writingCalls: 0, conversationCalls: 0 },
      { kind: "learner", name: "Ploy", costMicroUsd: 70_000, writingCalls: 0, conversationCalls: 2 },
      { kind: "removed", name: "", costMicroUsd: 1_100, writingCalls: 2, conversationCalls: 0 },
    ]);
    expect(s.learners.reduce((n, l) => n + l.costMicroUsd, 0) + s.thisMonth.eval.costMicroUsd).toBe(s.thisMonth.totalMicroUsd);
    // a removed learner's name is gone with the account: never shown
    expect(JSON.stringify(s)).not.toContain("Gone");
  });

  it("removed learners' rows of older months only: no removed line this month", async () => {
    await db.insert(user).values({ id: "gone", name: "Learner" });
    await insert({ user: "gone", cost: 500, at: new Date(DEC_START.getTime() - 1) });
    await db.delete(user).where(eq(user.id, "gone"));
    const s = await household();
    expect(s.learners.map((l) => l.kind)).toEqual(["owner"]);
    expect(s.lastMonth.totalMicroUsd).toBe(500);
  });

  it("cap set and not reached: what is left; one micro-dollar under the cap is not reached", async () => {
    await insert({ cost: 1_999_999 });
    const s = await household({ monthlyCapUsd: 2 });
    expect(s).toMatchObject({ capMicroUsd: 2_000_000, leftMicroUsd: 1, capReached: false });
    expect(checkBudget({ monthlyCapUsd: 2 }, s.thisMonth.totalMicroUsd)).toBe("ok");
  });

  it("cap overshot (a call that was in flight when the cap was hit): nothing left, never negative", async () => {
    await insert({ cost: 2_500_000 });
    const s = await household({ monthlyCapUsd: 2 });
    expect(s).toMatchObject({ capMicroUsd: 2_000_000, leftMicroUsd: 0, capReached: true });
  });

  it("no cap: no cap, nothing left to compute, never reached", async () => {
    await insert({ cost: 9_000_000 });
    const s = await household();
    expect(s).toMatchObject({ capMicroUsd: null, leftMicroUsd: null, capReached: false });
  });

  it("only rows of older months: zeros for both months, but there are rows (the settings block stays)", async () => {
    await insert({ cost: 5, at: new Date("2026-08-02T03:00:00Z") });
    const s = await household();
    expect(s.hasAnyCalls).toBe(true);
    expect(s.thisMonth.totalMicroUsd).toBe(0);
    expect(s.lastMonth.totalMicroUsd).toBe(0);
  });

  it("any row of the household counts for 'has rows' (another learner's, a removed learner's)", async () => {
    await insert({ user: null, cost: 5, at: new Date("2026-08-02T03:00:00Z") });
    expect((await household()).hasAnyCalls).toBe(true);
  });
});

describe("getAiSpendSummary: a learner who is not the owner (privacy, login plan G and M4)", () => {
  beforeEach(async () => {
    await learner("ploy", "Ploy");
  });

  it("only their own rows: this month, last month, features, unfinished; never the household's", async () => {
    await insert({ user: "ploy", cost: 30_000, feature: "conversation" });
    await insert({ user: "ploy", cost: 0, feature: "writing", outcome: "ai_busy" });
    await insert({ user: "ploy", cost: 800, at: new Date(DEC_START.getTime() - 1) });
    await insert({ cost: 777_777, feature: "writing" });
    await insert({ cost: 666_666, feature: "eval" });
    await insert({ user: null, cost: 555_555 });
    const s = await own();
    expect(s.thisMonth).toMatchObject({ totalMicroUsd: 30_000, calls: 2, failedCalls: 1, unfinishedCalls: 0 });
    expect(s.thisMonth.conversation).toEqual({ costMicroUsd: 30_000, calls: 1, failedCalls: 0, unfinishedCalls: 0 });
    expect(s.thisMonth.writing).toEqual({ costMicroUsd: 0, calls: 1, failedCalls: 1, unfinishedCalls: 0 });
    expect(s.thisMonth.eval).toEqual({ costMicroUsd: 0, calls: 0, failedCalls: 0, unfinishedCalls: 0 });
    expect(s.lastMonth.totalMicroUsd).toBe(800);
  });

  it("holds no figure, name or count of anyone else: exactly these fields, nothing of the owner's or a removed learner's rows", async () => {
    await insert({ user: "ploy", cost: 30_000 });
    await insert({ cost: 777_777 });
    await insert({ cost: 1_234, feature: "conversation", finished: false, at: new Date("2026-12-14T04:59:50Z") });
    await insert({ user: null, cost: 555_555 });
    const s = await own({ monthlyCapUsd: 5 });
    expect(Object.keys(s).sort()).toEqual(["capReached", "capSet", "hasAnyCalls", "lastMonth", "thisMonth", "view"]);
    const all = JSON.stringify(s);
    const total = await monthSpendMicroUsd(db, NOW);
    expect(total).toBe(1_364_566);
    // names, ids and every figure that would reveal the others: their rows, the household total, the cap, what is left
    for (const other of ["Pim", "local", "777777", "1234", "555555", String(total), "5000000", String(5_000_000 - total)]) expect(all, other).not.toContain(other);
    expect(s.thisMonth.unfinishedCalls).toBe(0);
  });

  it("the shared cap: set or not, and reached when the HOUSEHOLD is at it (only the yes/no, never the amount)", async () => {
    await insert({ user: "ploy", cost: 1 });
    expect(await own()).toMatchObject({ capSet: false, capReached: false });
    expect(await own({ monthlyCapUsd: 2 })).toMatchObject({ capSet: true, capReached: false });
    await insert({ cost: 1_999_999 });
    expect(await own({ monthlyCapUsd: 2 })).toMatchObject({ capSet: true, capReached: true });
    expect((await own({ monthlyCapUsd: 2 })).thisMonth.totalMicroUsd).toBe(1);
  });

  it("'has rows' is about their own rows only", async () => {
    await insert({ cost: 5 });
    expect((await own()).hasAnyCalls).toBe(false);
    await insert({ user: "ploy", cost: 5, at: new Date("2026-08-02T03:00:00Z") });
    expect((await own()).hasAnyCalls).toBe(true);
  });
});
