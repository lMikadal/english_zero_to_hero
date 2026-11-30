// roleplay on the server: ONE self-rated answer for the whole scripted conversation. The server runs the same grader as the
// device (one entry per turn of the lesson, one tick per goal, typed replies within the cap) and stores the answer as data.
// When it refuses (a device whose cached lesson differs from the server's), nothing is stored and the day still completes.
// @vitest-environment node
import { asc } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { computeLessonScore } from "@/db/queries/progress";
import { attempts } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { gradeExercise } from "@/lib/answers/grade";
import type { AttemptAnswer } from "@/lib/attempts/contract";
import { getCheckpoint, getLesson, getTaughtWords, getVocabEntry } from "@/lib/content/repo";
import type { Exercise, Lesson } from "@/lib/content/schema";
import { detectionAttempts } from "@/lib/progress/weakness";
import { handlePostAttempts, type AttemptsContent } from "./attempts-handler";
import { handleCompleteLesson } from "./complete-handler";
import { ANSWERS, attemptItem, finishDay, NOW, SESSION, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const BARE: Exercise = {
  id: "d001-speak-08", type: "roleplay", instruction: { th: "ฝึกสนทนา" }, scenario: { en: "You meet Sam.", th: "คุณเจอแซม" }, aiRole: "a new friend",
  goals: [{ en: "Say hello", th: "ทักทาย" }, { en: "Say your name", th: "บอกชื่อ" }],
};
const ITEM: Exercise = {
  ...BARE, id: "d001-speak-09",
  turns: [
    { partner: { en: "Hello!", th: "สวัสดี" }, sample: { en: "Hello! Nice to meet you.", th: "สวัสดี ยินดีที่ได้รู้จัก" } },
    { partner: { en: "What is your name?" }, sample: { en: "My name is Ann.", th: "ฉันชื่อแอน" }, hint: { th: "บอกชื่อของคุณ" } },
    { partner: { en: "Nice to meet you, Ann." }, sample: { en: "Nice to meet you.", th: "ยินดีที่ได้รู้จัก" } },
  ],
};
const day1 = (): Lesson => {
  const base = getLesson(1)!;
  return { ...base, sections: [...base.sections, { skill: "speaking", title: { en: "Talk", th: "สนทนา" }, exercises: [BARE, ITEM] }] };
};
const content: AttemptsContent = { getLesson: (d) => (d === 1 ? day1() : getLesson(d)), getCheckpoint: (d) => getCheckpoint(d), getTaughtWords: (d) => getTaughtWords(d), getVocab: (id) => getVocabEntry(id) };
type Turn = { mode: "spoken" } | { mode: "typed"; text: string };
const spoken: Turn = { mode: "spoken" };
const typed = (text: string): Turn => ({ mode: "typed", text });
const rp = (turns: Turn[] = [spoken, spoken, spoken], goals: boolean[] = [true, true]): AttemptAnswer => ({ kind: "roleplay", turns, goals });
const post = (...items: unknown[]) => handlePostAttempts({ attempts: items }, { db, userId, now: NOW, content });
const rows = () => db.select().from(attempts).orderBy(asc(attempts.createdAt), asc(attempts.id));
const outcome = (r: Awaited<ReturnType<typeof post>>) => (r.body as { results: { status: string; reason?: string }[] }).results.map((x) => [x.status, x.reason]);

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("POST /api/attempts: roleplay", () => {
  it("stores one row for the whole conversation: each turn's mode (and typed text) and the goal ticks; correct = every goal, score null", async () => {
    const answer = rp([spoken, typed("my name is ann"), spoken], [true, true]);
    const r = await post(attemptItem(ITEM.id, answer));
    expect(r.body).toMatchObject({ results: [{ status: "created", correct: true, score: null }] });
    expect(await rows()).toMatchObject([{ exerciseId: ITEM.id, exerciseType: "roleplay", day: 1, skill: "speaking", correct: true, score: null, attemptNo: 1, answer }]);
  });

  it("a goal left unticked is stored as not correct, still with a null score", async () => {
    const r = await post(attemptItem(ITEM.id, rp(undefined, [true, false])));
    expect(r.body).toMatchObject({ results: [{ status: "created", correct: false, score: null }] });
  });

  it("the lesson score and weakness detection ignore it: a right graded answer plus a roleplay with no goal met is still 100%, and is no evidence", async () => {
    await post(attemptItem("d001-listen-01", ANSWERS.listenChooseRight), attemptItem(ITEM.id, rp(undefined, [false, false])));
    expect(await computeLessonScore(db, userId, 1)).toBe(1);
    const stored = await rows();
    expect(stored).toHaveLength(2);
    expect(detectionAttempts(stored, NOW).map((a) => a.exerciseType)).toEqual(["listen_choose"]);
  });

  it("the answer must fit the lesson's script: a wrong number of turns or goals, a blank or padded typed reply, or another kind is refused; nothing is stored", async () => {
    const r = await post(
      attemptItem(ITEM.id, rp([spoken, spoken])), attemptItem(ITEM.id, rp([spoken, spoken, spoken, spoken])),
      attemptItem(ITEM.id, rp(undefined, [true])), attemptItem(ITEM.id, rp(undefined, [true, true, true])),
      attemptItem(ITEM.id, rp([typed("  "), spoken, spoken])), attemptItem(ITEM.id, rp([typed(" hi "), spoken, spoken])),
      attemptItem(ITEM.id, { kind: "self", rating: "ok" }), attemptItem(ITEM.id, { kind: "text", text: "Hello" }),
    );
    expect(outcome(r)).toEqual(Array(8).fill(["rejected", "kind_mismatch"]));
    expect(await rows()).toHaveLength(0);
  });

  it("the size cap is the contract's: a typed reply of 200 characters is stored, 201 make the item invalid (never truncated silently)", async () => {
    const r = await post(attemptItem(ITEM.id, rp([typed("a".repeat(200)), spoken, spoken])), attemptItem(ITEM.id, rp([typed("a".repeat(201)), spoken, spoken])));
    expect(outcome(r)).toEqual([["created", undefined], ["rejected", "invalid"]]);
    expect(((await rows())[0].answer as { turns: { text: string }[] }).turns[0].text).toHaveLength(200);
  });

  it("typed text is stored exactly as typed, as data: markup, quotes and SQL are just characters", async () => {
    const nasty = `<script>alert("x")</script> '; DROP TABLE attempts; -- &`;
    const r = await post(attemptItem(ITEM.id, rp([typed(nasty), spoken, spoken])));
    expect(outcome(r)).toEqual([["created", undefined]]);
    expect(((await rows())[0].answer as { turns: { text: string }[] }).turns[0].text).toBe(nasty);
    expect(await db.select().from(attempts)).toHaveLength(1); // the table is still there
  });

  it("a character that cannot be stored makes the item invalid, the batch goes on", async () => {
    const r = await post(attemptItem(ITEM.id, rp([typed("hi\u0000"), spoken, spoken])), attemptItem(ITEM.id, rp()));
    expect(outcome(r).map((x) => x[0])).toEqual(["rejected", "created"]);
  });

  it("no retry round: a second attempt is refused", async () => {
    expect(outcome(await post(attemptItem(ITEM.id, rp(), { attemptNo: 2 })))).toEqual([["rejected", "invalid"]]);
  });

  it("a roleplay without scripted turns has no attempt: refused as unsupported", async () => {
    expect(outcome(await post(attemptItem(BARE.id, rp())))).toEqual([["rejected", "unsupported"]]);
  });

  it("a roleplay answer sent to another type is refused", async () => {
    expect(outcome(await post(attemptItem("d001-speak-02", rp())))).toEqual([["rejected", "kind_mismatch"]]);
  });

  it("the same attempt sent twice (the offline queue resends) is stored once", async () => {
    const item = attemptItem(ITEM.id, rp());
    expect(outcome(await post(item))).toEqual([["created", undefined]]);
    expect(outcome(await post(item))).toEqual([["duplicate", undefined]]);
    expect(await rows()).toHaveLength(1);
  });

  it("replay: on a finished day it is stored as practice and leaves the lesson score alone", async () => {
    await post(attemptItem("d001-listen-01", ANSWERS.listenChooseRight));
    await finishDay(db, userId, 1);
    const r = await post(attemptItem(ITEM.id, rp(undefined, [false, false]), { source: "practice", sessionId: "22222222-2222-4222-8222-222222222222" }));
    expect(outcome(r)).toEqual([["created", undefined]]);
    expect((await rows()).map((x) => x.source).sort()).toEqual(["lesson", "practice"]);
    expect(await computeLessonScore(db, userId, 1)).toBe(1);
  });

  it("when the server refuses the roleplay answer the day still completes: nothing stored for it, no error, the next day opens", async () => {
    const r = await post(attemptItem("d001-listen-01", ANSWERS.listenChooseRight), attemptItem(ITEM.id, rp([spoken, spoken])));
    expect(outcome(r)).toEqual([["created", undefined], ["rejected", "kind_mismatch"]]);
    const done = await handleCompleteLesson({ day: 1, sessionId: SESSION, completedAt: NOW.toISOString() }, { db, userId, now: NOW });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ progress: { day: 1, status: "done", score: 1 }, currentDay: 2 });
    expect((await rows()).map((x) => x.exerciseId)).toEqual(["d001-listen-01"]);
  });

  it("server and device agree on every answer: both run gradeExercise on the lesson's own exercise", async () => {
    const inputs: AttemptAnswer[] = [
      rp(), rp([typed("Hello"), typed("I am Ann"), typed("Bye")], [false, true]), rp([spoken, spoken]), rp(undefined, [true]),
      rp([typed(" "), spoken, spoken]), rp([typed("a".repeat(200)), spoken, spoken]), rp([spoken, spoken, spoken, spoken, spoken]), { kind: "self", rating: "ok" },
    ];
    const r = await post(...inputs.map((a) => attemptItem(ITEM.id, a)));
    const server = outcome(r).map(([status, reason]) => (status === "created" ? "ok" : reason));
    const device = inputs.map((a) => { const g = gradeExercise(ITEM, a); return "error" in g ? g.error : "ok"; });
    expect(server).toEqual(device);
    expect(server.filter((x) => x === "ok")).toHaveLength(3);
  });
});
