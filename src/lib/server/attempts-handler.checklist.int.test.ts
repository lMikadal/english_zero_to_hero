// Checklist ticks on the challenge tasks (free_write / speak_answer with a `checklist`): the ticks travel in the attempt's
// answer (`checklist: boolean[]`, one per item) and are stored with it in `attempts.answer` (jsonb); no new column. The server
// runs the same grader as the device: a wrong number of ticks is refused. `score` stays null, so the lesson score and the
// weakness formulas never see these items (docs/PROGRESS.md section 1, rule 2).
// @vitest-environment node
import { asc } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { computeLessonScore } from "@/db/queries/progress";
import { attempts } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { AttemptAnswer } from "@/lib/attempts/contract";
import { getCheckpoint, getLesson, getTaughtWords, getVocabEntry } from "@/lib/content/repo";
import type { Exercise, Lesson } from "@/lib/content/schema";
import { detectionAttempts, detectWeaknesses } from "@/lib/progress/weakness";
import { handlePostAttempts, type AttemptsContent } from "./attempts-handler";
import { ANSWERS, attemptItem, NOW, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const LIST = [{ th: "ขึ้นต้นด้วย In my opinion," }, { th: "มีตัวอย่างที่ขึ้นต้นด้วย For example,", en: "For example," }, { th: "นับคำได้ 15 คำขึ้นไป" }];
const WRITE: Exercise = { id: "d001-write-09", type: "free_write", instruction: { th: "เขียนย่อหน้า แล้วติ๊กข้อที่ทำได้" }, prompt: "Write about you.", minWords: 15, checklist: LIST };
const SPEAK: Exercise = { id: "d001-speak-09", type: "speak_answer", instruction: { th: "พูดเรื่องตัวเอง แล้วติ๊กข้อที่พูดได้" }, prompt: "Tell me about you.", sampleAnswer: "My name is Ann.", checklist: LIST.slice(0, 2) };
const day1 = (): Lesson => {
  const base = getLesson(1)!;
  return { ...base, sections: [...base.sections, { skill: "writing", title: { en: "Challenge", th: "ภารกิจ" }, exercises: [WRITE, SPEAK] }] };
};
const content: AttemptsContent = { getLesson: (d) => (d === 1 ? day1() : getLesson(d)), getCheckpoint: (d) => getCheckpoint(d), getTaughtWords: (d) => getTaughtWords(d), getVocab: (id) => getVocabEntry(id) };
const enough = Array(15).fill("word").join(" ");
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

describe("POST /api/attempts: checklist ticks", () => {
  it("stores the ticks inside the answer (one boolean per item), score null; free_write correct = enough words, speak_answer = the rating", async () => {
    const w: AttemptAnswer = { kind: "text", text: enough, checklist: [true, false, true] };
    const s: AttemptAnswer = { kind: "self", rating: "unsure", checklist: [true, true] };
    const r = await post(attemptItem(WRITE.id, w), attemptItem(SPEAK.id, s));
    expect(r.body).toMatchObject({ results: [{ status: "created", correct: true, score: null }, { status: "created", correct: false, score: null }] });
    const stored = (await rows()).sort((a, b) => a.exerciseId.localeCompare(b.exerciseId)); // same createdAt: order by id is random
    expect(stored).toMatchObject([
      { exerciseId: SPEAK.id, exerciseType: "speak_answer", score: null, answer: s },
      { exerciseId: WRITE.id, exerciseType: "free_write", score: null, answer: w },
    ]);
  });

  it("nothing ticked is allowed", async () => {
    expect(outcome(await post(attemptItem(SPEAK.id, { kind: "self", rating: "ok", checklist: [false, false] })))).toEqual([["created", undefined]]);
  });

  it("a wrong number of ticks is refused (kind_mismatch) and nothing is stored; ticks on an item without a checklist too", async () => {
    const r = await post(
      attemptItem(WRITE.id, { kind: "text", text: enough, checklist: [true, true] }),
      attemptItem(WRITE.id, { kind: "text", text: enough, checklist: [true, true, true, true] }),
      attemptItem(SPEAK.id, { kind: "self", rating: "ok", checklist: [true, true, true] }),
      attemptItem("d001-speak-02", { kind: "self", rating: "ok", checklist: [true, true] }),
    );
    expect(outcome(r)).toEqual(Array(4).fill(["rejected", "kind_mismatch"]));
    expect(await rows()).toHaveLength(0);
  });

  it("a shape the contract refuses (11 ticks, numbers) is invalid", async () => {
    const r = await post(
      attemptItem(WRITE.id, { kind: "text", text: enough, checklist: Array(11).fill(true) }),
      attemptItem(WRITE.id, { kind: "text", text: enough, checklist: [1, 0, 1] } as never),
    );
    expect(outcome(r)).toEqual(Array(2).fill(["rejected", "invalid"]));
  });

  it("the same attempt sent twice (the offline queue resends) is stored once", async () => {
    const item = attemptItem(WRITE.id, { kind: "text", text: enough, checklist: [true, true, true] });
    expect(outcome(await post(item))).toEqual([["created", undefined]]);
    expect(outcome(await post(item))).toEqual([["duplicate", undefined]]);
    expect(await rows()).toHaveLength(1);
  });

  it("the lesson score and the weakness formulas ignore them: nothing ticked, rated unsure, too short, the lesson is still 100% and no weakness appears", async () => {
    await post(
      attemptItem("d001-listen-01", ANSWERS.listenChooseRight),
      attemptItem(WRITE.id, { kind: "text", text: "too short", checklist: [false, false, false] }),
      attemptItem(SPEAK.id, { kind: "self", rating: "unsure", checklist: [false, false] }),
    );
    expect(await computeLessonScore(db, userId, 1)).toBe(1);
    const stored = await rows();
    expect(stored).toHaveLength(3);
    expect(detectionAttempts(stored, NOW).map((a) => a.exerciseType)).toEqual(["listen_choose"]);
    const weak = detectWeaknesses(stored, NOW);
    expect([...weak.exerciseType, ...weak.skill]).toEqual([]);
  });

  it("an older client's answer without ticks is still stored (it may sit in an offline queue)", async () => {
    expect(outcome(await post(attemptItem(WRITE.id, { kind: "text", text: enough })))).toEqual([["created", undefined]]);
  });
});
