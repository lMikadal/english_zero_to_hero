// @vitest-environment node
// POST /api/attempts for a SOUND weak point (docs/PROGRESS.md 3.1): items come from content/drills/phoneme-<code>.json, are
// stored only when the server's rebuilt set holds them, carry the sound's tags, and never touch lesson progress; a passed
// retest counts towards closing the weak point by the same rule as every other angle.
import { randomUUID } from "node:crypto";
import { asc, sql as dsql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadDrillData } from "@/db/queries/drills";
import { attempts, progress } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { AttemptAnswer, AttemptInput } from "@/lib/attempts/contract";
import type { Exercise, Lesson } from "@/lib/content/schema";
import { dictation, phonemeDrillFixture, section } from "@/lib/drills/test-fixtures";
import type { DrillItem } from "@/lib/drills/types";
import { evaluateWeakness } from "@/lib/progress/drills";
import { weaknessTag, type Weakness } from "@/lib/progress/weakness";
import { handlePostAttempts, type AttemptsContent } from "./attempts-handler";
import { loadDrillSession } from "./drill-session";
import { NOW, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const DATE = "2026-11-25"; // NOW is 17:00 in Bangkok on this date
const YESTERDAY = new Date("2026-11-24T05:00:00Z");
const TH: Weakness = { angle: "phoneme", key: "phoneme:th" };
const TAG = weaknessTag(TH);
const FILE = phonemeDrillFixture(16, 8);

const full = (day: number, sections: Lesson["sections"]): Lesson => ({
  day, phase: 1, week: 1, type: "lesson", cefr: "A1", title: { en: `Day ${day}`, th: `วันที่ ${day}` }, objectives: [{ en: "x", th: "ไทย" }],
  estimatedMinutes: 10, vocab: [], sections,
});
const intro: Exercise = { id: "d002-pron-01", type: "phoneme_intro", instruction: { th: "ฟัง" }, phoneme: "th", ipa: "/θ/", tipTh: "ลิ้น", examples: ["three"] };
// day 2 teaches /θ/: the drill answers are stored with day 2
const LESSONS: Record<number, Lesson> = {
  1: full(1, [section("listening", [dictation(1, 1)])]),
  2: full(2, [section("pronunciation", [intro, dictation(2, 2)])]),
  3: full(3, [section("listening", [dictation(3, 1)])]),
};
const content: AttemptsContent = {
  getLesson: (d) => LESSONS[d] ?? null,
  getCheckpoint: () => null,
  getTaughtWords: () => new Map(),
  getVocab: () => null,
  getPhonemeDrill: (code) => (code === "th" ? FILE : null),
};

const post = (items: AttemptInput[]) => handlePostAttempts({ attempts: items }, { db, userId, now: NOW, content });
const results = async (items: AttemptInput[]) => {
  const res = await post(items);
  if (!("results" in res.body)) throw new Error(`expected results, got ${JSON.stringify(res.body)}`);
  return res.body.results;
};
const rows = () => db.select().from(attempts).where(dsql`${attempts.source} IN ('drill', 'retest')`).orderBy(asc(attempts.createdAt), asc(attempts.id));
const progressRows = () => db.select().from(progress).orderBy(asc(progress.day));
const session = async (round = 0) => {
  const s = await loadDrillSession(db, userId, TH, DATE, round, content);
  if (!s.ok) throw new Error(`no session: ${s.reason}`);
  return s;
};

function rightAnswer(ex: Exercise): AttemptAnswer {
  if (ex.type === "minimal_pair") return { kind: "pairs", selected: ex.pairs.map((p) => p.answer) };
  if (ex.type === "listen_choose") return { kind: "choice", selected: ex.answer };
  if (ex.type === "repeat_after_me") return { kind: "self", rating: "ok" };
  throw new Error(`no answer for ${ex.type}`);
}

function item(it: DrillItem | { id: string; exercise: Exercise }, source: "drill" | "retest", sessionId: string, over: Partial<AttemptInput> = {}): AttemptInput {
  return {
    id: randomUUID(), exerciseId: it.id, sessionId, source, attemptNo: 1, answer: rightAnswer(it.exercise),
    createdAt: new Date(NOW.getTime() - 60_000).toISOString(), drill: { weakness: TAG, date: DATE, round: 0 }, ...over,
  };
}

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 3);
  await db.execute(dsql`UPDATE profiles SET start_date = '2026-11-01' WHERE user_id = ${userId}`);
  await db.insert(progress).values([
    { userId, day: 1, status: "done", startedAt: YESTERDAY, completedAt: YESTERDAY, score: 0.5 },
    { userId, day: 2, status: "done", startedAt: YESTERDAY, completedAt: YESTERDAY, score: 0.5 },
    { userId, day: 3, status: "in_progress", startedAt: NOW },
  ]);
  // /θ/ heard wrong 4 times of 6 in lessons yesterday: a sound weak point when today began
  await db.insert(attempts).values(Array.from({ length: 6 }, (_, i) => ({
    id: randomUUID(), userId, exerciseId: "d002-pron-02", day: 2, skill: "pronunciation" as const, exerciseType: "minimal_pair", correct: i >= 4, score: i >= 4 ? 1 : 0,
    tags: ["phoneme:th"], source: "lesson" as const, attemptNo: 1, createdAt: new Date(YESTERDAY.getTime() - i * 60_000),
  })));
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("sound drill and retest answers", () => {
  it("stores a drill answer with source drill, the sound's tags, the day that teaches the sound and the pronunciation skill", async () => {
    const s = await session();
    const it0 = s.drill.find((i) => i.exercise.type === "minimal_pair")!;
    const a = item(it0, "drill", randomUUID());
    expect((await post([a])).body).toEqual({ results: [{ id: a.id, status: "created", correct: true, score: 1, items: [true] }] });
    expect((await rows())[0]).toMatchObject({
      exerciseId: it0.id, day: 2, skill: "pronunciation", exerciseType: "minimal_pair", source: "drill", tags: ["phoneme:th", TAG], attemptNo: 1, score: 1,
    });
  });

  it("stores a self-rated repeat in a drill (no score) and a retest answer as retest", async () => {
    const s = await session();
    const say = s.drill.find((i) => i.exercise.type === "repeat_after_me")!;
    const r = s.retest[0];
    const a = item(say, "drill", randomUUID());
    const b = item(r, "retest", randomUUID(), { answer: r.exercise.type === "listen_choose" ? { kind: "choice", selected: 1 } : { kind: "pairs", selected: ["b"] } });
    expect((await results([a, b])).map((x) => x.status)).toEqual(["created", "created"]);
    const stored = await rows();
    expect(stored.find((x) => x.id === a.id)).toMatchObject({ source: "drill", score: null, tags: ["phoneme:th", TAG] });
    expect(stored.find((x) => x.id === b.id)).toMatchObject({ source: "retest", score: 0, tags: ["phoneme:th", TAG] });
  });

  it("rejects an id that is not in that set as not_in_session, and a drill id outside a drill as invalid", async () => {
    const s = await session();
    const inSet = new Set([...s.drill, ...s.retest].map((i) => i.id));
    const outside = FILE.exercises.find((e) => !inSet.has(e.id))!;
    const notInSet = item({ id: outside.id, exercise: outside }, "drill", randomUUID());
    const retestAsDrill = item(s.retest[0], "drill", randomUUID());
    const unknown = item({ id: "pth-pair-99", exercise: FILE.exercises[0] }, "retest", randomUUID());
    const otherSound = item(s.drill[0], "drill", randomUUID(), { drill: { weakness: "weakness:phoneme:v", date: DATE, round: 0 } });
    const asLesson: AttemptInput = { ...item(s.drill[0], "drill", randomUUID()), source: "lesson", drill: undefined };
    expect(await results([notInSet, retestAsDrill, unknown, otherSound, asLesson])).toEqual([
      { id: notInSet.id, status: "rejected", reason: "not_in_session" },
      { id: retestAsDrill.id, status: "rejected", reason: "not_in_session" },
      { id: unknown.id, status: "rejected", reason: "not_in_session" },
      { id: otherSound.id, status: "rejected", reason: "weakness_closed" },
      { id: asLesson.id, status: "rejected", reason: "invalid" },
    ]);
    expect(await rows()).toHaveLength(0);
  });

  it("the same p… id twice in one session is already_answered; with source practice or checkpoint it is invalid", async () => {
    const s = await session();
    const sid = randomUUID();
    const first = item(s.drill[0], "drill", sid);
    const again = item(s.drill[0], "drill", sid);
    expect((await results([first, again])).map((r) => r.status === "rejected" ? r.reason : r.status)).toEqual(["created", "already_answered"]);
    const later = item(s.drill[0], "drill", sid);
    expect(await results([later])).toEqual([{ id: later.id, status: "rejected", reason: "already_answered" }]);
    const practice: AttemptInput = { ...item(s.drill[1], "drill", randomUUID()), source: "practice", drill: undefined };
    const checkpoint: AttemptInput = { ...item(s.drill[1], "drill", randomUUID()), source: "checkpoint", drill: undefined };
    expect(await results([practice, checkpoint])).toEqual([
      { id: practice.id, status: "rejected", reason: "invalid" },
      { id: checkpoint.id, status: "rejected", reason: "invalid" },
    ]);
  });

  it("a drill file that exists but cannot be loaded answers 503 (the queue retries), stores nothing and rejects nothing", async () => {
    const s = await session();
    const broken: AttemptsContent = { ...content, getPhonemeDrill: () => { throw new Error("half-written file"); } };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const a = item(s.drill.find((i) => i.exercise.type === "minimal_pair")!, "drill", randomUUID());
    const res = await handlePostAttempts({ attempts: [a] }, { db, userId, now: NOW, content: broken });
    expect(res.status).toBe(503);
    expect(await rows()).toHaveLength(0);
    // once the file loads again, the same queued answer is stored
    expect(await results([a])).toEqual([{ id: a.id, status: "created", correct: true, score: 1, items: [true] }]);
  });

  it("a sound with no file at all is rejected as before (not_in_session), not retried", async () => {
    const s = await session();
    const none: AttemptsContent = { ...content, getPhonemeDrill: () => null };
    const a = item(s.drill[0], "drill", randomUUID());
    const res = await handlePostAttempts({ attempts: [a] }, { db, userId, now: NOW, content: none });
    expect(res).toEqual({ status: 200, body: { results: [{ id: a.id, status: "rejected", reason: "not_in_session" }] } });
  });

  it("never touches lesson progress", async () => {
    const before = await progressRows();
    const s = await session();
    const res = await results([...s.drill.map((it) => item(it, "drill", randomUUID())), ...s.retest.map((it) => item(it, "retest", randomUUID()))]);
    expect(res.every((r) => r.status === "created")).toBe(true);
    expect(await progressRows()).toEqual(before);
  });

  it("a passed retest counts like any other angle's: with a pass on an earlier day, today's pass makes the sound fixed and closes it", async () => {
    const earlier = randomUUID();
    await db.insert(attempts).values(Array.from({ length: 8 }, (_, i) => ({
      id: randomUUID(), userId, exerciseId: `pth-pair-${String(i + 1).padStart(2, "0")}`, day: 2, skill: "pronunciation" as const, exerciseType: "minimal_pair", correct: true, score: 1,
      tags: ["phoneme:th", TAG], source: "retest" as const, sessionId: earlier, attemptNo: 1, createdAt: new Date(NOW.getTime() - 86_400_000 + i * 1000),
    })));
    const s = await session();
    const today = randomUUID();
    const res = await results(s.retest.map((it) => item(it, "retest", today)));
    expect(res.every((r) => r.status === "created")).toBe(true);
    const data = await loadDrillData(db, userId, "Asia/Bangkok", {});
    const ev = evaluateWeakness(data.attempts, TH, new Date(NOW.getTime() + 1000), "Asia/Bangkok");
    expect(ev.sessions.map((x) => x.passed)).toEqual([true, true]);
    expect(ev.status).toBe("fixed");
    const after = item(s.drill[0], "drill", randomUUID());
    expect((await post([after])).body).toEqual({ results: [{ id: after.id, status: "rejected", reason: "weakness_closed" }] });
  });
});
