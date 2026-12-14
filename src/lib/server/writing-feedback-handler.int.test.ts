// @vitest-environment node
// POST /api/ai/writing-feedback against a real Postgres, with FakeClaudePort (nothing reaches the real API:
// vitest.network-guard.ts). docs/plans/ai-plan.md 3.4 (the exercise comes from the content), 3.6 (codes), 3.7 (ledger,
// rate limit, cap), 3.8 (no text stored or logged), D2 (advice only: nothing else is written).
import { and, eq, isNull, sql as dsql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiCalls, progress } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { fakeError, fakeOk, FakeClaudePort } from "@/lib/ai/fake-client";
import { AI_ERROR_CODES, type ClaudePort, type CompleteRequest, type CompleteResult } from "@/lib/ai/port";
import { costMicroUsd, maxCallCostMicroUsd } from "@/lib/ai/pricing";
import { AI_CALL_DEADLINE_MS, AI_IN_FLIGHT_STALE_MS } from "@/lib/ai/rate-limit";
import { buildWritingRequest, WRITING_SYSTEM_PROMPT } from "@/lib/ai/writing/prompt";
import type { Lesson, VocabItem } from "@/lib/content/schema";
import { writingFeedbackStatus } from "@/lib/writing-feedback/contract";
import { seedLocal } from "./test-helpers";
import { handleWritingFeedback, type WritingFeedbackContent } from "./writing-feedback-handler";

const { sql, db } = connectTestDb();
let userId: string;

const NOW = new Date("2026-12-13T05:00:00.000Z");
const MIN = 60_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const SECRET = "LEARNER-TEXT-must-never-be-stored-or-logged";
const TEXT = `I like rice. ${SECRET}`;
// a stand-in, deliberately not shaped like a real key (src/lib/ai/secret-scan.test.ts)
const ON = { ANTHROPIC_API_KEY: "test-key-not-real", AI_WRITING_ENABLED: "true", AI_WRITING_MODEL: "claude-haiku-5-5" };
const USAGE = { input: 1200, output: 400, cacheRead: 0, cacheWrite: 0 };

// Content is injected (docs/TESTING.md: tests never depend on which days exist in content/).
const lesson = (day: number, cefr: Lesson["cefr"]): Lesson =>
  ({
    day,
    cefr,
    sections: [
      {
        skill: "writing",
        exercises: [
          { id: `d00${day}-write-05`, type: "free_write", instruction: { th: "เขียน" }, prompt: "Write two sentences about your breakfast.", minWords: 5, rubric: ["Uses the past simple"] },
          { id: `d00${day}-write-06`, type: "use_in_sentence", instruction: { th: "แต่งประโยค" }, vocabId: "v-rice", prompt: "Use the word in a sentence about food." },
          { id: `d00${day}-write-01`, type: "fill_blank", instruction: { th: "เติมคำ" }, text: "I ___ rice.", answer: ["like"] },
        ],
      },
    ],
  }) as unknown as Lesson;
const CONTENT: WritingFeedbackContent = {
  getLesson: (day) => (day <= 2 ? lesson(day, day === 1 ? "A1" : "A2") : null),
  getCheckpoint: () => null,
  getVocab: (id) => (id === "v-rice" ? ({ id, word: "rice" } as VocabItem) : null),
};

/** The pessimistic maximum of the default request (pricing.ts): what an unfinished row and a no-usage timeout record. */
const MAX_COST = maxCallCostMicroUsd(buildWritingRequest({ model: "claude-haiku-5-5", prompt: "Write two sentences about your breakfast.", learnerText: TEXT, level: "A1", targetWords: [] }));
/** Every table except ai_calls, row by row as text: the advice-only check (plan D2). */
const snapshot = async () => {
  const tables = await sql<{ name: string }[]>`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'ai_calls' ORDER BY 1`;
  const out: Record<string, string[]> = {};
  for (const { name } of tables) out[name] = (await sql<{ r: string }[]>`SELECT t::text AS r FROM ${sql(name)} t ORDER BY 1`).map((x) => x.r);
  return out;
};
const good = (text = TEXT) => ({ inputIssue: "none", errors: [], corrected: text, verdict: "correct", praiseTh: "เขียนได้ดีมาก" });
const body = (over: Record<string, unknown> = {}) => ({ day: 1, exerciseId: "d001-write-05", text: TEXT, ...over });
const check = (b: unknown, port: ClaudePort, env: Record<string, string> = ON, content = CONTENT) =>
  handleWritingFeedback(b, { db, userId, now: NOW, env, port, content, clock: () => NOW });
const calls = () => db.select().from(aiCalls).orderBy(aiCalls.createdAt);
const seedCall = (over: Partial<typeof aiCalls.$inferInsert> = {}) =>
  db.insert(aiCalls).values({ userId, feature: "writing", model: "claude-haiku-5-5", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costMicroUsd: 0, outcome: "ok", createdAt: ago(MIN), finishedAt: ago(MIN), ...over });

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("a successful check", () => {
  it("answers the validated feedback, calls once with the model of the config and the exercise of the content", async () => {
    const port = new FakeClaudePort([fakeOk(good(), { usage: USAGE })]);
    const r = await check(body(), port);
    expect(r).toEqual({ status: 200, body: { ok: true, feedback: good() } });
    expect(port.calls).toHaveLength(1);
    const req = port.calls[0];
    expect(req.model).toBe("claude-haiku-5-5");
    expect(req.system).toBe(WRITING_SYSTEM_PROMPT);
    expect(req.signal).toBeInstanceOf(AbortSignal);
    const submission = JSON.parse(String(req.messages[0].content).replace(/^<submission>\n|\n<\/submission>$/g, ""));
    expect(submission).toEqual({ task: "Write two sentences about your breakfast.", level: "A1", targetWords: [], learnerText: TEXT });
  });

  it("use_in_sentence: the target word comes from the word bank and the level from the lesson", async () => {
    await db.execute(dsql`UPDATE profiles SET current_day = 2 WHERE user_id = ${userId}`);
    const port = new FakeClaudePort([fakeOk(good())]);
    expect((await check(body({ day: 2, exerciseId: "d002-write-06" }), port)).status).toBe(200);
    const submission = JSON.parse(String(port.calls[0].messages[0].content).replace(/^<submission>\n|\n<\/submission>$/g, ""));
    expect(submission).toMatchObject({ task: "Use the word in a sentence about food.", level: "A2", targetWords: ["rice"] });
  });

  it("the text is trimmed before it is sent", async () => {
    const port = new FakeClaudePort([fakeOk(good("I like rice."))]);
    expect((await check(body({ text: "  I like rice.\n " }), port)).status).toBe(200);
    expect(String(port.calls[0].messages[0].content)).toContain('"learnerText":"I like rice."');
  });

  it("records one finished ledger row with the answering model, tokens and cost, and no text anywhere", async () => {
    const port = new FakeClaudePort([fakeOk(good(), { usage: USAGE })]);
    await check(body(), port);
    const [row, ...rest] = await calls();
    expect(rest).toHaveLength(0);
    expect(row).toMatchObject({ userId, feature: "writing", model: "claude-haiku-5-5", inputTokens: 1200, outputTokens: 400, costMicroUsd: costMicroUsd("claude-haiku-5-5", USAGE), outcome: "ok", createdAt: NOW, finishedAt: NOW });
    expect(JSON.stringify(await sql`SELECT * FROM ai_calls`)).not.toContain(SECRET);
  });

  it("writes nothing else: every other table is byte-for-byte unchanged (advice only, plan D2)", async () => {
    await db.insert(progress).values({ userId, day: 1, status: "done", startedAt: ago(60 * MIN), completedAt: ago(30 * MIN) });
    const before = await snapshot();
    expect(Object.keys(before)).toEqual(expect.arrayContaining(["attempts", "progress", "profiles", "srs_cards", "check_ins", "jigsaw_pieces", "jigsaw_solved"]));
    expect((await check(body(), new FakeClaudePort([fakeOk(good())]))).status).toBe(200);
    expect(await snapshot()).toEqual(before);
    expect(JSON.stringify(await snapshot())).not.toContain(SECRET);
  });

  it("writes nothing else on a failure (invalid output) or a request refused by the rate limit either", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await db.insert(progress).values({ userId, day: 1, status: "done", startedAt: ago(60 * MIN), completedAt: ago(30 * MIN) });
    const before = await snapshot();
    expect((await check(body(), new FakeClaudePort([fakeOk({ ...good(), verdict: "needs_work" }, { usage: USAGE })]))).status).toBe(502);
    expect(await snapshot()).toEqual(before);
    for (let i = 0; i < 20; i++) await seedCall({ createdAt: ago((50 - i) * MIN), finishedAt: ago((50 - i) * MIN) });
    expect((await check(body(), new FakeClaudePort())).status).toBe(429);
    expect(await snapshot()).toEqual(before);
  });
});

describe("the exercise is looked up on the server", () => {
  it.each([
    ["an exercise the lesson does not have", body({ exerciseId: "d001-write-09" })],
    ["an exercise id of another day", body({ exerciseId: "d002-write-05" })],
  ])("%s: 404 unknown_exercise, no call, no row", async (_n, b) => {
    const port = new FakeClaudePort();
    expect(await check(b, port)).toEqual({ status: 404, body: { ok: false, code: "unknown_exercise" } });
    expect(port.calls).toHaveLength(0);
    expect(await calls()).toHaveLength(0);
  });

  it("a day without a lesson file, or a file that fails to load: 404 unknown_exercise", async () => {
    const port = new FakeClaudePort();
    const none: WritingFeedbackContent = { ...CONTENT, getLesson: () => null };
    const broken: WritingFeedbackContent = { ...CONTENT, getLesson: () => { throw new Error("bad file"); } };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await check(body(), port, ON, none)).status).toBe(404);
    expect((await check(body(), port, ON, broken)).status).toBe(404);
    expect(port.calls).toHaveLength(0);
  });

  it("an exercise that is not free_write or use_in_sentence: 400 not_writing_exercise, no call", async () => {
    const port = new FakeClaudePort();
    expect(await check(body({ exerciseId: "d001-write-01" }), port)).toEqual({ status: 400, body: { ok: false, code: "not_writing_exercise" } });
    expect(port.calls).toHaveLength(0);
  });

  it("a day the learner may not open yet: 403 locked_day, no call, no row", async () => {
    const port = new FakeClaudePort();
    expect(await check(body({ day: 2, exerciseId: "d002-write-05" }), port)).toEqual({ status: 403, body: { ok: false, code: "locked_day" } });
    expect(port.calls).toHaveLength(0);
    expect(await calls()).toHaveLength(0);
  });
});

describe("failures of the call", () => {
  it.each(AI_ERROR_CODES.filter((c) => c !== "ai_cap_reached"))("port error %s: its code and status, recorded with what the API billed", async (code) => {
    const port = new FakeClaudePort([fakeError(code, { usage: USAGE, model: "claude-haiku-5-5" })]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await check(body(), port);
    expect(r).toEqual({ status: writingFeedbackStatus(code), body: { ok: false, code } });
    const [row] = await calls();
    expect(row).toMatchObject({ outcome: code, costMicroUsd: costMicroUsd("claude-haiku-5-5", USAGE), finishedAt: NOW });
  });

  it("a timeout or network failure without usage may still have been billed: recorded at the call's maximum cost", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await check(body(), new FakeClaudePort([fakeError("ai_timeout")]))).status).toBe(502);
    expect((await calls())[0]).toMatchObject({ outcome: "ai_timeout", costMicroUsd: MAX_COST, model: "claude-haiku-5-5" });
    await db.delete(aiCalls);
    expect((await check(body(), new FakeClaudePort([fakeError("ai_unavailable")]))).status).toBe(502);
    expect((await calls())[0]).toMatchObject({ outcome: "ai_unavailable", costMicroUsd: MAX_COST });
    expect(MAX_COST).toBeGreaterThan(0);
  });

  it.each(["ai_busy", "ai_billing", "ai_not_configured"] as const)("%s without usage was refused before any work: cost 0", async (code) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await check(body(), new FakeClaudePort([fakeError(code)]));
    expect((await calls())[0]).toMatchObject({ outcome: code, costMicroUsd: 0 });
  });

  it("output that fails the schema or the consistency rules: 502 ai_invalid_output, billed and recorded as ai_unavailable, no retry", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const port = new FakeClaudePort([fakeOk({ ...good(), verdict: "needs_work" }, { usage: USAGE }), fakeOk(good())]);
    expect(await check(body(), port)).toEqual({ status: 502, body: { ok: false, code: "ai_invalid_output" } });
    expect(port.calls).toHaveLength(1);
    expect(port.remaining).toBe(1);
    expect((await calls())[0]).toMatchObject({ outcome: "ai_unavailable", costMicroUsd: costMicroUsd("claude-haiku-5-5", USAGE) });
  });

  it("a port that throws: 502 ai_unavailable, recorded at the maximum cost (it may have reached the API), logged without the text", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const port: ClaudePort = { complete: async () => { throw new Error(`boom ${SECRET}`); } };
    expect(await check(body(), port)).toEqual({ status: 502, body: { ok: false, code: "ai_unavailable" } });
    expect((await calls())[0]).toMatchObject({ outcome: "ai_unavailable", costMicroUsd: MAX_COST, finishedAt: NOW });
    const logged = JSON.stringify([...warn.mock.calls, ...error.mock.calls]);
    expect(logged).not.toContain(SECRET);
    expect(logged).not.toContain("I like rice");
  });

  it("every failure is logged as one line with numbers only (feature, model, outcome, tokens, latency)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await check(body(), new FakeClaudePort([fakeError("ai_truncated", { usage: USAGE, model: "claude-haiku-5-5" })]));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]).toEqual(["ai writing check failed", { feature: "writing", model: "claude-haiku-5-5", outcome: "ai_truncated", inputTokens: 1200, outputTokens: 400, latencyMs: 0 }]);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(SECRET);
  });
});

describe("rate limit (1 in flight, 20 per hour), kept in ai_calls so it survives a restart", () => {
  it("the 21st request in an hour: 429 ai_busy with Retry-After, no call and no new row", async () => {
    for (let i = 0; i < 20; i++) await seedCall({ createdAt: ago((50 - i) * MIN), finishedAt: ago((50 - i) * MIN) });
    const port = new FakeClaudePort();
    const r = await check(body(), port);
    expect(r).toEqual({ status: 429, body: { ok: false, code: "ai_busy" }, headers: { "Retry-After": "600" } });
    expect(port.calls).toHaveLength(0);
    expect(await calls()).toHaveLength(20);
  });

  it("19 in the last hour (and older ones): allowed", async () => {
    for (let i = 0; i < 19; i++) await seedCall({ createdAt: ago((50 - i) * MIN), finishedAt: ago((50 - i) * MIN) });
    for (let i = 0; i < 5; i++) await seedCall({ createdAt: ago((61 + i) * MIN), finishedAt: ago((61 + i) * MIN) });
    expect((await check(body(), new FakeClaudePort([fakeOk(good())]))).status).toBe(200);
  });

  it("counts failures and cost-0 rows too, of this learner's writing feature only", async () => {
    for (let i = 0; i < 20; i++) await seedCall({ outcome: i % 2 ? "ai_cap_reached" : "ai_unavailable", createdAt: ago((50 - i) * MIN) });
    expect((await check(body(), new FakeClaudePort())).status).toBe(429);
    await db.delete(aiCalls);
    for (let i = 0; i < 20; i++) await seedCall({ feature: i % 2 ? "eval" : "conversation", createdAt: ago((50 - i) * MIN) });
    expect((await check(body(), new FakeClaudePort([fakeOk(good())]))).status).toBe(200);
  });

  it("a second request while the first is still waiting for the API: 429 ai_busy; the first still answers", async () => {
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const inCall = new Promise<void>((r) => (started = r));
    const blocking: ClaudePort = {
      complete: async (): Promise<CompleteResult> => {
        started();
        await gate;
        return fakeOk(good());
      },
    };
    const first = check(body(), blocking);
    await inCall;
    const [marker] = await db.select().from(aiCalls).where(and(eq(aiCalls.userId, userId), isNull(aiCalls.finishedAt)));
    // the unfinished row holds the call's maximum cost, so a crash or a failed final update never under-counts the month
    expect(marker).toMatchObject({ outcome: "ai_unavailable", costMicroUsd: MAX_COST, createdAt: NOW, finishedAt: null });
    const second = new FakeClaudePort();
    expect(await check(body(), second)).toEqual({ status: 429, body: { ok: false, code: "ai_busy" }, headers: { "Retry-After": "60" } });
    expect(second.calls).toHaveLength(0);
    release();
    expect((await first).status).toBe(200);
    const rows = await calls();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: marker.id, outcome: "ok", finishedAt: NOW });
  });

  it("two requests at the same instant: exactly one reaches the API", async () => {
    // the call is held open until the other request has been answered (or 2 s): an instant fake could otherwise finish
    // and fill in its marker before the second request gets the lock, and a call after the first has finished is allowed
    let release!: () => void;
    const otherAnswered = new Promise<void>((r) => (release = r));
    let reached = 0;
    const port: ClaudePort = {
      complete: async (): Promise<CompleteResult> => {
        reached++;
        await Promise.race([otherAnswered, new Promise((r) => setTimeout(r, 2_000))]);
        return fakeOk(good());
      },
    };
    const answered = (p: ReturnType<typeof check>) => p.then((r) => {
      if (r.status === 429) release();
      return r;
    });
    const results = await Promise.all([answered(check(body(), port)), answered(check(body(), port))]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 429]);
    expect(reached).toBe(1);
  });

  it("an unfinished row younger than 60 s blocks; one older (a crashed call) does not, and stays as an ai_unavailable row", async () => {
    await seedCall({ outcome: "ai_unavailable", createdAt: ago(30_000), finishedAt: null });
    expect(await check(body(), new FakeClaudePort())).toEqual({ status: 429, body: { ok: false, code: "ai_busy" }, headers: { "Retry-After": "30" } });
    await db.delete(aiCalls);
    await seedCall({ outcome: "ai_unavailable", createdAt: ago(61_000), finishedAt: null });
    expect((await check(body(), new FakeClaudePort([fakeOk(good())]))).status).toBe(200);
    expect((await calls()).map((r) => [r.outcome, r.finishedAt === null])).toEqual([["ai_unavailable", true], ["ok", false]]);
  });

  it("the marker is stamped after the lock is held, and the call is aborted at that instant + the deadline, before the marker goes stale", async () => {
    // clock: 1st reading (inside the transaction, lock held) = T0, a lock wait before it does not matter; the 2nd (just
    // before the call) is T0 + deadline - 30 ms, as if 49.97 s had passed: the abort must then fire about 30 ms later
    const T0 = new Date(NOW.getTime() + 45_000); // e.g. after a 45 s wait for the profile lock
    const readings = [T0, new Date(T0.getTime() + AI_CALL_DEADLINE_MS - 30)];
    let reads = 0;
    const clock = () => readings[Math.min(reads++, readings.length - 1)];
    let abortedAfterMs: number | null = null;
    const honouring: ClaudePort = {
      complete: (r) =>
        new Promise<CompleteResult>((resolve) => {
          const t = Date.now();
          const safety = setTimeout(() => resolve(fakeOk(good())), 2_000); // never reached when the deadline works
          r.signal?.addEventListener("abort", () => {
            clearTimeout(safety);
            abortedAfterMs = Date.now() - t;
            resolve({ kind: "error", code: "ai_timeout" });
          });
        }),
    };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await handleWritingFeedback(body(), { db, userId, now: NOW, env: ON, port: honouring, content: CONTENT, clock });
    expect(r).toEqual({ status: 502, body: { ok: false, code: "ai_timeout" } });
    expect(abortedAfterMs).not.toBeNull();
    expect(abortedAfterMs!).toBeLessThan(1_000);
    const [row] = await calls();
    expect(row.createdAt).toEqual(T0);
    expect(AI_CALL_DEADLINE_MS).toBeLessThan(AI_IN_FLIGHT_STALE_MS);
  });
});

describe("monthly cap (AI_MONTHLY_CAP_USD)", () => {
  const CAPPED = { ...ON, AI_MONTHLY_CAP_USD: "0.01" };

  it("an unfinished row of a crashed call (any age) counts at its maximum cost: the month total is never too low", async () => {
    const TINY = { ...ON, AI_MONTHLY_CAP_USD: "0.001" };
    expect(MAX_COST).toBeGreaterThanOrEqual(1_000); // one Haiku call at full max_tokens is above this test's cap
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // a request that crashes after the marker: its row stays unfinished at the maximum
    const crash: ClaudePort = { complete: () => new Promise<CompleteResult>(() => {}) };
    void check(body(), crash, TINY);
    await expect.poll(async () => (await calls()).length).toBe(1);
    expect((await calls())[0]).toMatchObject({ finishedAt: null, costMicroUsd: MAX_COST });
    await db.update(aiCalls).set({ createdAt: ago(2 * 60 * MIN) }); // long stale, still unfinished
    const port = new FakeClaudePort();
    expect(await check(body(), port, TINY)).toEqual({ status: 429, body: { ok: false, code: "ai_cap_reached" } });
    expect(port.calls).toHaveLength(0);
  });

  it("spend at the cap: 429 ai_cap_reached, no call, a cost-0 row that counts in the hourly limit", async () => {
    await seedCall({ costMicroUsd: 10_000, createdAt: ago(2 * 60 * MIN), finishedAt: ago(2 * 60 * MIN) });
    const port = new FakeClaudePort();
    expect(await check(body(), port, CAPPED)).toEqual({ status: 429, body: { ok: false, code: "ai_cap_reached" } });
    expect(port.calls).toHaveLength(0);
    expect((await calls())[1]).toMatchObject({ outcome: "ai_cap_reached", costMicroUsd: 0, createdAt: NOW, finishedAt: NOW });
  });

  it("refusals are bounded: after 20 cap rows in an hour the next request is ai_busy and writes nothing", async () => {
    await seedCall({ costMicroUsd: 10_000, createdAt: ago(2 * 60 * MIN), finishedAt: ago(2 * 60 * MIN) });
    for (let i = 0; i < 20; i++) await seedCall({ outcome: "ai_cap_reached", createdAt: ago((50 - i) * MIN), finishedAt: ago((50 - i) * MIN) });
    expect((await check(body(), new FakeClaudePort(), CAPPED)).body).toEqual({ ok: false, code: "ai_busy" });
    expect(await calls()).toHaveLength(21);
  });

  it("under the cap: the call goes through", async () => {
    await seedCall({ costMicroUsd: 9_999 });
    expect((await check(body(), new FakeClaudePort([fakeOk(good())]), CAPPED)).status).toBe(200);
  });
});

describe("off states never reach the database", () => {
  it("feature off: 503 ai_not_configured and no row", async () => {
    const port = new FakeClaudePort();
    expect(await check(body(), port, { ...ON, AI_WRITING_ENABLED: "false" })).toEqual({ status: 503, body: { ok: false, code: "ai_not_configured" } });
    expect(await calls()).toHaveLength(0);
  });
});
