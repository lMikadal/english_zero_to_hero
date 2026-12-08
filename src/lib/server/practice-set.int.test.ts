// @vitest-environment node
// POST /api/practice/complete with kind "set": the end of a "เลือกฝึกเอง" set (docs/plans/replay-plan.md, section 9).
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { activityDays, profiles, progress } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { AttemptAnswer, CompletePracticeResponse } from "@/lib/attempts/contract";
import { handlePostAttempts } from "./attempts-handler";
import { handleCompletePractice } from "./practice-complete-handler";
import { ANSWERS, attemptItem, finishDay, NOW, PRACTICE_SESSION, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

// Days 1-3 are finished on 2026-11-25 (Bangkok); the set is taken the next day, so all three are in it.
const DAY2 = new Date(NOW.getTime() + 86_400_000); // 2026-11-26T10:00Z = 17:00 in Bangkok
const DATE2 = "2026-11-26";
const OTHER_SESSION = "55555555-5555-4555-8555-555555555555";
const body = (over: Record<string, unknown> = {}) => ({ kind: "set", skill: "reading", date: DATE2, n: 1, sessionId: PRACTICE_SESSION, completedAt: DAY2.toISOString(), ...over });
const complete = (b: unknown, now = DAY2) => handleCompletePractice(b, { db, userId, now });
const ok = (r: Awaited<ReturnType<typeof complete>>) => {
  expect(r.status).toBe(200);
  return r.body as CompletePracticeResponse;
};
const t = (s: number) => new Date(DAY2.getTime() - s * 1000).toISOString();
const practice = (exerciseId: string, answer: AttemptAnswer, over: Record<string, unknown> = {}) =>
  attemptItem(exerciseId, answer, { source: "practice", sessionId: PRACTICE_SESSION, createdAt: t(60), ...over });
const send = (...items: ReturnType<typeof attemptItem>[]) => handlePostAttempts({ attempts: items }, { db, userId, now: DAY2 });
const activity = () => db.select().from(activityDays).where(eq(activityDays.userId, userId)).orderBy(asc(activityDays.localDate));
const snapshot = async () => ({
  progress: await db.select().from(progress).orderBy(asc(progress.day)),
  profiles: await db.select().from(profiles).orderBy(asc(profiles.userId)),
});

// reading: one read_passage a day (d001: 1 question, answer 1; d002/d003: 2 questions, answers [1, 0])
const READ = {
  d1Right: { kind: "choices", selected: [1] } as AttemptAnswer,
  d2Half: { kind: "choices", selected: [1, 1] } as AttemptAnswer,
  d3Wrong: { kind: "choices", selected: [0, 1] } as AttemptAnswer,
  d3Right: { kind: "choices", selected: [1, 0] } as AttemptAnswer,
};

async function finish(...days: number[]) {
  for (const d of days) await finishDay(db, userId, d);
}

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("request checks", () => {
  it("400 for a malformed set body", async () => {
    for (const bad of [body({ n: 0 }), body({ skill: "vocabulary" }), body({ date: "26-11-2026" }), { ...body(), day: 1 }]) {
      expect((await complete(bad)).status).toBe(400);
    }
  });

  it("409 not_replayable while the finished lessons hold fewer than 3 exercises of the skill", async () => {
    await finish(1, 2);
    expect(await complete(body())).toEqual({ status: 409, body: { error: "not_replayable" } });
    await finishDay(db, userId, 3);
    // day 3 was finished on 2026-11-25 too: now there are three reading exercises
    expect((await complete(body())).status).toBe(200);
  });

  it("a lesson finished on the set's own date is not part of that day's set", async () => {
    await finish(1, 2);
    await finishDay(db, userId, 3, DAY2); // finished on 2026-11-26
    expect((await complete(body())).status).toBe(409);
    expect((await complete(body({ date: "2026-11-27", completedAt: new Date(DAY2.getTime() + 86_400_000).toISOString() }), new Date(DAY2.getTime() + 86_400_000))).status).toBe(200);
  });

  it("409 for a date after the learner's today, or not a real date", async () => {
    await finish(1, 2, 3);
    expect((await complete(body({ date: "2026-11-27" }))).status).toBe(409);
    expect((await complete(body({ date: "2026-02-30" }))).status).toBe(409);
  });
});

describe("session score", () => {
  beforeEach(async () => {
    await finish(1, 2, 3);
  });

  it("is the mean of this session's first graded practice attempts at the set's exercises, across days", async () => {
    await send(
      practice("d001-read-01", READ.d1Right), // 1
      practice("d002-read-01", READ.d2Half), // 0.5
      practice("d003-read-01", READ.d3Wrong, { createdAt: t(50) }), // 0
      practice("d003-read-01", READ.d3Right, { createdAt: t(40), attemptNo: 2 }), // retry round: ignored
      practice("d001-listen-01", ANSWERS.listenChooseWrong), // not in the reading set: ignored
      practice("d002-read-01", READ.d3Right, { sessionId: OTHER_SESSION }), // another session: ignored
    );
    const res = ok(await complete(body()));
    expect(res.session).toEqual({ sessionId: PRACTICE_SESSION, day: null, skill: "reading", score: 0.5, graded: 3 });
    expect(res.lessonScore).toBeNull();
  });

  it("is null with graded 0 when the session has no scored answer (the screen's 'no graded items' case)", async () => {
    const res = ok(await complete(body()));
    expect(res.session).toMatchObject({ score: null, graded: 0 });
  });
});

describe("streak", () => {
  beforeEach(async () => {
    await finish(1, 2, 3); // activity on 2026-11-25 (lessons)
  });

  it("counts the set's date once with source practice, and completing again changes nothing", async () => {
    await send(practice("d002-read-01", READ.d2Half));
    const first = ok(await complete(body()));
    expect(first.countedForStreak).toBe(true);
    expect(first.streak).toEqual({ current: 2, longest: 2 });
    const again = ok(await complete(body()));
    expect(again).toEqual(first);
    const rows = await activity();
    expect(rows.map((r) => [r.localDate, r.source])).toEqual([["2026-11-25", "lesson"], [DATE2, "practice"]]);
  });

  it("is not counted without a stored practice answer of this session at the set's exercises", async () => {
    await send(practice("d001-listen-01", ANSWERS.listenChooseRight)); // practice, but not in the set
    await send(practice("d001-read-01", READ.d1Right, { sessionId: OTHER_SESSION })); // in the set, another session
    const res = ok(await complete(body()));
    expect(res.countedForStreak).toBe(false);
    expect(res.streak).toEqual({ current: 1, longest: 1 });
    expect((await activity()).map((r) => r.localDate)).toEqual(["2026-11-25"]);
  });

  it("a self-rated answer is activity too (speaking set)", async () => {
    await send(practice("d001-speak-01", ANSWERS.selfOk));
    const res = ok(await complete(body({ skill: "speaking" })));
    expect(res.session).toMatchObject({ skill: "speaking", score: null, graded: 0 });
    expect(res.countedForStreak).toBe(true);
  });

  it("an old client clock never back-fills a day before the set's date", async () => {
    await send(practice("d001-read-01", READ.d1Right));
    await complete(body({ completedAt: new Date(NOW.getTime() - 3 * 86_400_000).toISOString() }));
    expect((await activity()).map((r) => r.localDate)).toEqual(["2026-11-25", DATE2]);
  });
});

describe("guard", () => {
  it("a set and its answers leave progress and profiles byte-identical", async () => {
    await finish(1, 2, 3);
    const before = await snapshot();
    await send(practice("d001-read-01", READ.d1Right), practice("d003-read-01", READ.d3Wrong), practice("d003-read-01", READ.d3Right, { attemptNo: 2 }));
    ok(await complete(body()));
    ok(await complete(body({ n: 2 })));
    await complete(body({ skill: "listening", n: 3 }));
    expect(await snapshot()).toEqual(before);
  });
});
