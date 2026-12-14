// @vitest-environment node
// The usage ledger (docs/plans/ai-plan.md 3.7): one ai_calls row per call whatever the outcome, the month sum in the
// household's zone (login plan G), and meteredComplete with FakeClaudePort. Nothing here reaches the real API (vitest.network-guard.ts).
import { eq, sql as dsql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiCalls, user } from "@/db/schema";
import { cleanDatabase, connectTestDb, pgErrorCode } from "@/db/test-utils";
import { seedLocal } from "@/lib/server/test-helpers";
import { monthSpendMicroUsd } from "./budget";
import { fakeError, fakeOk, FakeClaudePort } from "./fake-client";
import { meteredComplete, recordCall } from "./ledger";
import { AI_ERROR_CODES, type ClaudePort, type CompleteRequest, type CompleteResult } from "./port";

const { sql, db } = connectTestDb();
let userId: string;

const NOW = new Date("2026-12-11T05:00:00.000Z"); // 11 Dec, 12:00 in Bangkok
const SECRET = "LEARNER-TEXT-must-never-be-stored-or-logged";
const request = (over: Partial<CompleteRequest> = {}): CompleteRequest => ({
  model: "claude-sonnet-5-5",
  system: `system ${SECRET}`,
  messages: [{ role: "user", content: `please check: ${SECRET}` }],
  maxTokens: 600,
  effort: "low",
  ...over,
});
const NO_CAP = { monthlyCapUsd: null };
const rows = () => db.select().from(aiCalls).orderBy(aiCalls.createdAt);
const row = (over: Partial<Parameters<typeof recordCall>[1]> = {}): Parameters<typeof recordCall>[1] => ({
  userId,
  feature: "writing",
  model: "claude-haiku-5-5",
  usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  costMicroUsd: 0,
  outcome: "ok",
  createdAt: NOW,
  ...over,
});

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1); // profile timezone Asia/Bangkok
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("ai_calls table", () => {
  it("stores counts, integer cost, outcome and when it finished (PR 5: the in-flight marker), and no text column at all", async () => {
    await recordCall(db, row({ usage: { input: 10, output: 20, cacheRead: 30, cacheWrite: 40 }, costMicroUsd: 123, outcome: "ai_truncated" }));
    const [r] = await rows();
    expect(Object.keys(r).sort()).toEqual(
      ["id", "userId", "feature", "model", "inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens", "costMicroUsd", "outcome", "createdAt", "finishedAt"].sort(),
    );
    expect(r).toMatchObject({ userId, feature: "writing", model: "claude-haiku-5-5", inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 40, costMicroUsd: 123, outcome: "ai_truncated", createdAt: NOW, finishedAt: NOW });
  });

  it("checks: feature and outcome value sets, non-negative counts and cost; outlives the user (user_id SET NULL, login plan G)", async () => {
    const insert = (over: Partial<typeof aiCalls.$inferInsert>) =>
      db.insert(aiCalls).values({ userId, feature: "writing", model: "m", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costMicroUsd: 0, outcome: "ok", ...over } as typeof aiCalls.$inferInsert);
    for (const bad of [
      { feature: "chat" },
      { outcome: "ai_oops" },
      { inputTokens: -1 },
      { outputTokens: -1 },
      { cacheReadTokens: -1 },
      { cacheWriteTokens: -1 },
      { costMicroUsd: -1 },
      { model: "" },
    ]) {
      expect(await pgErrorCode(insert(bad as Partial<typeof aiCalls.$inferInsert>)), JSON.stringify(bad)).toBe("23514");
    }
    expect(await pgErrorCode(insert({ userId: "nobody" }))).toBe("23503");
    expect(await pgErrorCode(insert({ inputTokens: 1.5 }))).toBeDefined();
    for (const outcome of ["ok", ...AI_ERROR_CODES] as const) await insert({ outcome });
    for (const feature of ["writing", "conversation", "eval"] as const) await insert({ feature });
    const before = (await rows()).length;
    await db.delete(user).where(eq(user.id, userId));
    const after = await rows();
    expect(after).toHaveLength(before);
    expect(after.every((r) => r.userId === null)).toBe(true);
  });

  it("has an index for the household month sum (created_at) and one for a learner's rows (user, created_at)", async () => {
    const idx = await db.execute(dsql`SELECT indexdef FROM pg_indexes WHERE tablename = 'ai_calls'`);
    expect(idx.map((i) => String(i.indexdef))).toEqual(expect.arrayContaining([expect.stringMatching(/\(user_id, created_at\)/), expect.stringMatching(/\(created_at\)/)]));
  });
});

describe("monthSpendMicroUsd (the household's month: every learner, removed learners and the eval)", () => {
  it("sums this calendar month in the household zone only: the first instant counts, the last one before it does not", async () => {
    const decStart = new Date("2026-11-30T17:00:00.000Z"); // 1 Dec 00:00 Bangkok
    await recordCall(db, row({ costMicroUsd: 1_000, createdAt: decStart }));
    await recordCall(db, row({ costMicroUsd: 20, createdAt: NOW }));
    await recordCall(db, row({ costMicroUsd: 0, outcome: "ai_busy", createdAt: NOW }));
    await recordCall(db, row({ costMicroUsd: 500_000, createdAt: new Date(decStart.getTime() - 1) })); // November
    await recordCall(db, row({ costMicroUsd: 700_000, createdAt: new Date("2026-12-31T17:00:00.000Z") })); // January
    expect(await monthSpendMicroUsd(db, NOW)).toBe(1_020);
    expect(await monthSpendMicroUsd(db, new Date(decStart.getTime() - 1))).toBe(500_000);
  });

  it("is zero with no rows; counts every learner, the rows of a removed learner (user_id NULL) and the eval", async () => {
    expect(await monthSpendMicroUsd(db, NOW)).toBe(0);
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    await recordCall(db, row({ userId: "other", costMicroUsd: 99 }));
    await recordCall(db, row({ costMicroUsd: 1 }));
    await recordCall(db, row({ feature: "eval", costMicroUsd: 1_000 }));
    await db.insert(user).values({ id: "gone", name: "Gone", email: "gone@example.com" });
    await recordCall(db, row({ userId: "gone", costMicroUsd: 20_000 }));
    expect(await monthSpendMicroUsd(db, NOW)).toBe(21_100);
    await db.delete(user).where(eq(user.id, "gone"));
    expect(await monthSpendMicroUsd(db, NOW)).toBe(21_100);
  });

  it("the household month is the owner's profile zone (every profile has the same zone today); no owner = Asia/Bangkok", async () => {
    // a second learner in another zone does not move the month: only the owner's zone counts
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    await db.execute(dsql`INSERT INTO profiles (user_id, start_date, timezone) VALUES ('other', '2026-12-01', 'America/New_York')`);
    // 1 Dec 03:00 UTC is 30 Nov in New York, 1 Dec in Bangkok
    await recordCall(db, row({ userId: "other", costMicroUsd: 7, createdAt: new Date("2026-12-01T03:00:00.000Z") }));
    // local is not the owner yet: Bangkok
    expect(await monthSpendMicroUsd(db, NOW)).toBe(7);
    // the owner in New York: that row is November now
    await db.execute(dsql`UPDATE "user" SET is_owner = true WHERE id = ${userId}`);
    await db.execute(dsql`UPDATE profiles SET timezone = 'America/New_York' WHERE user_id = ${userId}`);
    expect(await monthSpendMicroUsd(db, new Date("2026-12-01T03:30:00.000Z"))).toBe(7);
    expect(await monthSpendMicroUsd(db, NOW)).toBe(0);
    // the owner's zone, not the other learner's: the owner back in Bangkok makes it December again
    await db.execute(dsql`UPDATE profiles SET timezone = 'Asia/Bangkok' WHERE user_id = ${userId}`);
    expect(await monthSpendMicroUsd(db, NOW)).toBe(7);
  });

  it("sums above the int4 range without overflow", async () => {
    await recordCall(db, row({ costMicroUsd: 2_000_000_000 }));
    await recordCall(db, row({ costMicroUsd: 2_000_000_000 }));
    expect(await monthSpendMicroUsd(db, NOW)).toBe(4_000_000_000);
  });
});

describe("meteredComplete", () => {
  const run = (port: ClaudePort, over: { config?: { monthlyCapUsd: number | null }; req?: CompleteRequest; now?: Date; uid?: string } = {}) =>
    meteredComplete(db, port, { userId: over.uid ?? userId, feature: "writing", config: over.config ?? NO_CAP, request: over.req ?? request(), now: over.now ?? NOW });

  it("ok: returns the port's result unchanged and records the reported model, tokens and cost", async () => {
    const answer = fakeOk("Fine.", { model: "claude-sonnet-5-5", usage: { input: 1_000, output: 200, cacheRead: 0, cacheWrite: 0 } });
    const port = new FakeClaudePort([answer]);
    expect(await run(port)).toEqual(answer);
    expect(port.calls).toHaveLength(1);
    const [r] = await rows();
    expect(r).toMatchObject({ userId, feature: "writing", model: "claude-sonnet-5-5", inputTokens: 1_000, outputTokens: 200, costMicroUsd: 4_000, outcome: "ok", createdAt: NOW });
  });

  it("a different answering model (server-side fallback) is recorded as reported and priced at the top rate", async () => {
    const port = new FakeClaudePort([fakeOk("x", { model: "claude-sonnet-5", usage: { input: 1_000, output: 0, cacheRead: 0, cacheWrite: 0 } })]);
    await run(port);
    expect((await rows())[0]).toMatchObject({ model: "claude-sonnet-5", costMicroUsd: 4_000 });
  });

  it("every error code: returned unchanged, recorded with the requested model and cost 0", async () => {
    for (const code of AI_ERROR_CODES.filter((c) => c !== "ai_cap_reached")) {
      const port = new FakeClaudePort([fakeError(code)]);
      expect(await run(port, { req: request({ model: "claude-opus-5-5" }) })).toEqual({ kind: "error", code });
    }
    const all = await rows();
    expect(all.map((r) => r.outcome).sort()).toEqual(AI_ERROR_CODES.filter((c) => c !== "ai_cap_reached").sort());
    for (const r of all) expect(r).toMatchObject({ model: "claude-opus-5-5", costMicroUsd: 0, inputTokens: 0, outputTokens: 0 });
  });

  it("an error that carries usage (truncated, refused) is priced and recorded like an answer: what the API billed", async () => {
    const usage = { input: 1_000, output: 2_000, cacheRead: 0, cacheWrite: 0 };
    const truncated = fakeError("ai_truncated", { usage, model: "claude-sonnet-5-5" });
    expect(await run(new FakeClaudePort([truncated]), { req: request({ model: "claude-opus-5-5" }) })).toEqual(truncated);
    // no model reported: the requested one is recorded and priced
    expect(await run(new FakeClaudePort([fakeError("ai_refused", { usage })]), { req: request({ model: "claude-opus-5-5" }) })).toEqual({ kind: "error", code: "ai_refused", usage });
    const [a, b] = await rows();
    expect(a).toMatchObject({ outcome: "ai_truncated", model: "claude-sonnet-5-5", inputTokens: 1_000, outputTokens: 2_000, costMicroUsd: 22_000 });
    expect(b).toMatchObject({ outcome: "ai_refused", model: "claude-opus-5-5", costMicroUsd: 44_000 });
  });

  it("the cap counts billed errors: a truncated call that reaches the cap refuses the next call", async () => {
    await recordCall(db, row({ costMicroUsd: 990_000 }));
    const usage = { input: 0, output: 1_000, cacheRead: 0, cacheWrite: 0 }; // sonnet: 10_000 micro-USD
    await run(new FakeClaudePort([fakeError("ai_truncated", { usage, model: "claude-sonnet-5-5" })]), { config: { monthlyCapUsd: 1 } });
    expect(await monthSpendMicroUsd(db, NOW)).toBe(1_000_000);
    const next = new FakeClaudePort([fakeOk("never")]);
    expect(await run(next, { config: { monthlyCapUsd: 1 } })).toEqual({ kind: "error", code: "ai_cap_reached" });
    expect(next.calls).toHaveLength(0);
  });

  it("no cap: never refuses, whatever was spent", async () => {
    await recordCall(db, row({ costMicroUsd: 10 ** 12 }));
    const port = new FakeClaudePort([fakeOk("ok")]);
    expect((await run(port)).kind).toBe("ok");
  });

  it("under the cap the call goes through; at the cap it answers ai_cap_reached, never calls the port, and records the refusal at cost 0", async () => {
    await recordCall(db, row({ costMicroUsd: 999_999 }));
    const port = new FakeClaudePort([fakeOk("ok", { usage: { input: 10, output: 0, cacheRead: 0, cacheWrite: 0 } })]);
    expect((await run(port, { config: { monthlyCapUsd: 1 } })).kind).toBe("ok"); // haiku 10 input = 1 micro-USD -> exactly at the cap now
    expect(await monthSpendMicroUsd(db, NOW)).toBe(1_000_000);

    const refused = new FakeClaudePort([fakeOk("never")]);
    expect(await run(refused, { config: { monthlyCapUsd: 1 } })).toEqual({ kind: "error", code: "ai_cap_reached" });
    expect(refused.calls).toHaveLength(0);
    const last = (await rows()).at(-1);
    expect(last).toMatchObject({ outcome: "ai_cap_reached", costMicroUsd: 0, model: "claude-sonnet-5-5" });
  });

  it("next month starts from zero again", async () => {
    await recordCall(db, row({ costMicroUsd: 5_000_000 }));
    const port = new FakeClaudePort([fakeOk("ok")]);
    expect((await run(port, { config: { monthlyCapUsd: 1 }, now: new Date("2026-12-31T17:00:00.000Z") })).kind).toBe("ok");
  });

  it("two calls at once near the cap: both pass the check (in-flight calls are not counted), so the overshoot is at most their own cost; the next call is refused", async () => {
    await recordCall(db, row({ costMicroUsd: 999_000 }));
    // a port that holds every call until both have arrived: both budget checks are done before either row is written
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let arrived = 0;
    const answer = fakeOk("ok", { model: "claude-sonnet-5-5", usage: { input: 5_000, output: 0, cacheRead: 0, cacheWrite: 0 } }); // 10_000 micro-USD
    const port: ClaudePort = {
      async complete(): Promise<CompleteResult> {
        arrived += 1;
        if (arrived === 2) release();
        await gate;
        return answer;
      },
    };
    const both = await Promise.all([run(port, { config: { monthlyCapUsd: 1 } }), run(port, { config: { monthlyCapUsd: 1 } })]);
    expect(both.map((r) => r.kind)).toEqual(["ok", "ok"]);
    expect(await monthSpendMicroUsd(db, NOW)).toBe(1_019_000); // 19_000 over: the two in-flight calls

    const after = new FakeClaudePort([fakeOk("never")]);
    expect(await run(after, { config: { monthlyCapUsd: 1 } })).toEqual({ kind: "error", code: "ai_cap_reached" });
    expect(after.calls).toHaveLength(0);
  });

  it("a ledger write failure still returns the model's answer, and logs one line without any request or answer text", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const answer = fakeOk(`reply ${SECRET}`, { model: "claude-sonnet-5-5", usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 } });
    // "nobody" has no user row: the insert fails on the foreign key
    expect(await run(new FakeClaudePort([answer]), { uid: "nobody" })).toEqual(answer);
    expect(await run(new FakeClaudePort([fakeError("ai_busy")]), { uid: "nobody" })).toEqual({ kind: "error", code: "ai_busy" });
    expect(log).toHaveBeenCalledTimes(2);
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain("ai ledger write failed");
    expect(logged).toContain("claude-sonnet-5-5");
    expect(logged).not.toContain(SECRET);
    expect(await rows()).toHaveLength(0);
  });

  it("a port that throws (a bug, not an API failure) is recorded as ai_unavailable at cost 0 and the error is rethrown", async () => {
    const port = new FakeClaudePort([]); // throws: no scripted result
    await expect(run(port)).rejects.toThrow(/no scripted result/);
    expect((await rows())[0]).toMatchObject({ outcome: "ai_unavailable", costMicroUsd: 0, model: "claude-sonnet-5-5" });
  });

  it("the row is written for a fresh id each call", async () => {
    await run(new FakeClaudePort([fakeOk("a")]));
    await run(new FakeClaudePort([fakeOk("b")]));
    const ids = (await rows()).map((r) => r.id);
    expect(new Set(ids).size).toBe(2);
    expect(ids.every((id) => /^[0-9a-f-]{36}$/.test(id))).toBe(true);
  });
});
