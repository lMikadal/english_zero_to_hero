// @vitest-environment node
// Two learners and the AI routes (docs/plans/login-plan.md G, L4): the monthly cap (AI_MONTHLY_CAP_USD) is the
// household's, every learner's rows count against it; the hourly limits and "one call in flight" stay per learner. With a
// cap set, the check and the in-flight marker run under one household-wide lock (a Postgres advisory transaction lock), so
// two learners calling at once cannot both pass the check on the same spend. FakeClaudePort only: nothing reaches the API.
import { sql as dsql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiCalls, profiles, user } from "@/db/schema";
import { cleanDatabase, connectTestDb, testDatabaseUrl } from "@/db/test-utils";
import { AI_CAP_LOCK_KEY } from "@/lib/ai/budget";
import { fakeOk, FakeClaudePort } from "@/lib/ai/fake-client";
import type { ClaudePort, CompleteResult } from "@/lib/ai/port";
import { maxCallCostMicroUsd } from "@/lib/ai/pricing";
import { buildWritingRequest } from "@/lib/ai/writing/prompt";
import type { Lesson, VocabItem } from "@/lib/content/schema";
import { handleWritingFeedback, type WritingFeedbackContent } from "./writing-feedback-handler";

const { sql, db } = connectTestDb();

const NOW = new Date("2026-12-13T05:00:00.000Z");
const MIN = 60_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const TEXT = "I like rice and I eat it every day.";
const ON = { ANTHROPIC_API_KEY: "test-key-not-real", AI_WRITING_ENABLED: "true", AI_WRITING_MODEL: "claude-haiku-5-5" };
const CAPPED = { ...ON, AI_MONTHLY_CAP_USD: "0.01" }; // 10_000 micro-USD

const lesson = { day: 1, cefr: "A1", sections: [{ skill: "writing", exercises: [{ id: "d001-write-05", type: "free_write", instruction: { th: "เขียน" }, prompt: "Write two sentences about your breakfast.", minWords: 5, rubric: [] }] }] } as unknown as Lesson;
const CONTENT: WritingFeedbackContent = { getLesson: (day) => (day === 1 ? lesson : null), getCheckpoint: () => null, getVocab: () => null as VocabItem | null };
const MAX_COST = maxCallCostMicroUsd(buildWritingRequest({ model: "claude-haiku-5-5", prompt: "Write two sentences about your breakfast.", learnerText: TEXT, level: "A1", targetWords: [] }));
const good = () => ({ inputIssue: "none", errors: [], corrected: TEXT, verdict: "correct", praiseTh: "เขียนได้ดีมาก" });
const body = { day: 1, exerciseId: "d001-write-05", text: TEXT };
const check = (userId: string, port: ClaudePort, env: Record<string, string> = ON) => handleWritingFeedback(body, { db, userId, now: NOW, env, port, content: CONTENT, clock: () => NOW });
const seedCall = (over: Partial<typeof aiCalls.$inferInsert> = {}) =>
  db.insert(aiCalls).values({ userId: "local", feature: "writing", model: "claude-haiku-5-5", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costMicroUsd: 0, outcome: "ok", createdAt: ago(MIN), finishedAt: ago(MIN), ...over });

async function learner(id: string, owner = false) {
  await db.insert(user).values({ id, name: "Learner", email: id === "local" ? "local@local.invalid" : null, loginName: id, loginKey: id, isOwner: owner });
  await db.insert(profiles).values({ userId: id, startDate: "2026-11-25", timezone: "Asia/Bangkok" });
}

beforeEach(async () => {
  await cleanDatabase(sql);
  await learner("local", true);
  await learner("ploy");
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("the monthly cap is the household's", () => {
  it("the owner's spend at the cap refuses the other learner too (ai_cap_reached, no call)", async () => {
    await seedCall({ userId: "local", costMicroUsd: 10_000, createdAt: ago(3 * 60 * MIN), finishedAt: ago(3 * 60 * MIN) });
    const port = new FakeClaudePort();
    expect(await check("ploy", port, CAPPED)).toEqual({ status: 429, body: { ok: false, code: "ai_cap_reached" } });
    expect(port.calls).toHaveLength(0);
  });

  it("two learners' spend adds up: each under the cap alone, together at it", async () => {
    await seedCall({ userId: "local", costMicroUsd: 6_000, createdAt: ago(3 * 60 * MIN), finishedAt: ago(3 * 60 * MIN) });
    await seedCall({ userId: "ploy", costMicroUsd: 4_000, createdAt: ago(3 * 60 * MIN), finishedAt: ago(3 * 60 * MIN) });
    for (const who of ["local", "ploy"]) expect((await check(who, new FakeClaudePort(), CAPPED)).body).toEqual({ ok: false, code: "ai_cap_reached" });
  });

  it("the rows of a removed learner and of the eval still count", async () => {
    await seedCall({ userId: "ploy", costMicroUsd: 7_000, createdAt: ago(3 * 60 * MIN), finishedAt: ago(3 * 60 * MIN) });
    await db.delete(user).where(dsql`${user.id} = 'ploy'`);
    await seedCall({ userId: "local", feature: "eval", costMicroUsd: 3_000, createdAt: ago(3 * 60 * MIN), finishedAt: ago(3 * 60 * MIN) });
    expect((await check("local", new FakeClaudePort(), CAPPED)).body).toEqual({ ok: false, code: "ai_cap_reached" });
  });

  it("under the household cap: the call goes through", async () => {
    await seedCall({ userId: "local", costMicroUsd: 5_000, createdAt: ago(3 * 60 * MIN), finishedAt: ago(3 * 60 * MIN) });
    await seedCall({ userId: "ploy", costMicroUsd: 4_999, createdAt: ago(3 * 60 * MIN), finishedAt: ago(3 * 60 * MIN) });
    expect((await check("ploy", new FakeClaudePort([fakeOk(good())]), CAPPED)).status).toBe(200);
  });

  it("two learners at once near the cap: the check waits for the household lock, then exactly one call starts and the other is refused (overshoot at most one call's maximum cost)", async () => {
    // spend + one call's maximum reaches the cap: the first marker (written at the maximum) must stop the second call
    expect(MAX_COST).toBeGreaterThanOrEqual(1_000);
    await seedCall({ userId: "local", costMicroUsd: 9_000, createdAt: ago(3 * 60 * MIN), finishedAt: ago(3 * 60 * MIN) });
    // another connection holds the household lock: both requests must queue behind it, not check the cap yet
    const holder = postgres(testDatabaseUrl(), { max: 1, onnotice: () => {} });
    let release!: () => void;
    let taken!: () => void;
    const lockTaken = new Promise<void>((r) => (taken = r));
    const released = new Promise<void>((r) => (release = r));
    const held = holder.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(${AI_CAP_LOCK_KEY})`;
      taken();
      await released;
    });
    try {
      await lockTaken;
      // the call is held open until the other request has been answered (or 2 s), so the first marker is still the
      // maximum (unfinished) when the second request checks the cap
      let answered!: () => void;
      const otherAnswered = new Promise<void>((r) => (answered = r));
      let reached = 0;
      const port: ClaudePort = {
        complete: async (): Promise<CompleteResult> => {
          reached++;
          await Promise.race([otherAnswered, new Promise((r) => setTimeout(r, 2_000))]);
          return fakeOk(good());
        },
      };
      const run = (who: string) =>
        check(who, port, CAPPED).then((r) => {
          if (r.status === 429) answered();
          return r;
        });
      const both = Promise.all([run("local"), run("ploy")]);
      await new Promise((r) => setTimeout(r, 400));
      expect(reached).toBe(0);
      expect(await db.select().from(aiCalls)).toHaveLength(1);
      release();
      const results = await both;
      expect(results.map((r) => r.status).sort()).toEqual([200, 429]);
      expect(results.find((r) => r.status === 429)!.body).toEqual({ ok: false, code: "ai_cap_reached" });
      expect(reached).toBe(1);
    } finally {
      release();
      await held;
      await holder.end();
    }
  });

  it("without a cap the household lock is not taken: a learner's call never waits for it", async () => {
    const holder = postgres(testDatabaseUrl(), { max: 1, onnotice: () => {} });
    let release!: () => void;
    let taken!: () => void;
    const lockTaken = new Promise<void>((r) => (taken = r));
    const held = holder.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(${AI_CAP_LOCK_KEY})`;
      taken();
      await new Promise<void>((r) => (release = r));
    });
    try {
      await lockTaken;
      expect((await check("ploy", new FakeClaudePort([fakeOk(good())]))).status).toBe(200);
    } finally {
      release();
      await held;
      await holder.end();
    }
  });
});

describe("hourly limits and one call in flight stay per learner", () => {
  it("one learner at the hourly limit: that learner gets ai_busy, the other still gets an answer", async () => {
    for (let i = 0; i < 20; i++) await seedCall({ userId: "local", createdAt: ago((50 - i) * MIN), finishedAt: ago((50 - i) * MIN) });
    expect((await check("local", new FakeClaudePort())).status).toBe(429);
    expect((await check("ploy", new FakeClaudePort([fakeOk(good())]))).status).toBe(200);
  });

  it("one learner's call in flight does not block the other learner (and the other way round)", async () => {
    await seedCall({ userId: "local", outcome: "ai_unavailable", createdAt: ago(10_000), finishedAt: null });
    expect((await check("local", new FakeClaudePort())).body).toEqual({ ok: false, code: "ai_busy" });
    expect((await check("ploy", new FakeClaudePort([fakeOk(good())]))).status).toBe(200);
    await db.delete(aiCalls);
    await seedCall({ userId: "ploy", outcome: "ai_unavailable", createdAt: ago(10_000), finishedAt: null });
    expect((await check("ploy", new FakeClaudePort())).body).toEqual({ ok: false, code: "ai_busy" });
    expect((await check("local", new FakeClaudePort([fakeOk(good())]))).status).toBe(200);
  });

  it("two learners at the same instant, no cap: both calls reach the API (no household serialisation of the calls)", async () => {
    let arrived = 0;
    let both!: () => void;
    const together = new Promise<void>((r) => (both = r));
    const port: ClaudePort = {
      complete: async (): Promise<CompleteResult> => {
        if (++arrived === 2) both();
        await Promise.race([together, new Promise((r) => setTimeout(r, 2_000))]);
        return fakeOk(good());
      },
    };
    const results = await Promise.all([check("local", port), check("ploy", port)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(arrived).toBe(2);
  });
});
