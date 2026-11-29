// The lesson summary of POST /api/lessons/complete (`summary`): the number of words learned is the SAME number the home page
// and /practice show (getReviewSummary().withCard), and the plan is estimatePace's answer for this learner.
// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { profiles, progress } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { CompleteLessonResponse } from "@/lib/attempts/contract";
import { estimatePace } from "@/lib/progress/pace";
import { getReviewSummary } from "@/lib/srs/cards";
import { handleCompleteLesson } from "./complete-handler";
import { NOW, seedLocal, SESSION } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const complete = async (day: number, now = NOW) => {
  const r = await handleCompleteLesson({ day, sessionId: SESSION, completedAt: now.toISOString() }, { db, userId, now });
  expect(r.status).toBe(200);
  return r.body as CompleteLessonResponse;
};
const home = async (now = NOW) => (await getReviewSummary(db, userId, now)).withCard;
const setStart = (startDate: string) => db.update(profiles).set({ startDate }).where(eq(profiles.userId, userId));

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("summary.wordsLearned", () => {
  it("after day 1: the 5 words of day 1, the same number the home page shows", async () => {
    const body = await complete(1);
    expect(body.summary?.wordsLearned).toBe(5);
    expect(body.summary?.wordsLearned).toBe(await home());
  });

  it("grows with every finished lesson and always equals the home page's number (days 1 to 6; day 6 is a review day with no new words)", async () => {
    const seen: number[] = [];
    for (let day = 1; day <= 6; day++) {
      const body = await complete(day);
      expect(body.summary?.wordsLearned, `day ${day}`).toBe(await home());
      seen.push(body.summary!.wordsLearned);
    }
    expect(seen.slice(0, 5)).toEqual([...seen.slice(0, 5)].sort((a, b) => a - b));
    expect(new Set(seen.slice(0, 5)).size).toBe(5);
    expect(seen[5]).toBe(seen[4]); // the review day adds nothing
  });

  it("only the FIRST completion of a day carries a summary: completing a finished day again reports the stored state without one", async () => {
    const first = await complete(1);
    expect(first.summary).toBeDefined();
    await complete(2);
    const again = await complete(1);
    expect(again).not.toHaveProperty("summary");
    expect(again.progress).toEqual(first.progress);
    expect(await db.select().from(progress)).toHaveLength(2);
  });
});

describe("summary.plan (docs/PROGRESS.md section 5)", () => {
  const planFor = async (startDate: string, lessons: number) => {
    await setStart(startDate);
    let body!: CompleteLessonResponse;
    for (let day = 1; day <= lessons; day++) body = await complete(day);
    return body.summary?.plan;
  };

  it("a learner who started today and finished day 1 is on track", async () => {
    expect(await planFor("2026-11-25", 1)).toMatchObject({ status: "on_track", daysBehind: -1 });
  });

  it("started 5 days ago, 3 lessons done: slightly behind by 2 days", async () => {
    expect(await planFor("2026-11-20", 3)).toMatchObject({ status: "slightly_behind", daysBehind: 2 });
  });

  it("started 24 days ago, 2 lessons done: behind, with the days and a projected finish date", async () => {
    const plan = await planFor("2026-11-01", 2);
    expect(plan).toMatchObject({ status: "behind", daysBehind: 22 });
    expect(plan?.projectedFinish).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("is estimatePace's own answer for the stored progress rows (the lesson just finished included)", async () => {
    const plan = await planFor("2026-11-10", 4);
    const rows = await db.select().from(progress).where(eq(progress.userId, userId));
    const pace = estimatePace({ startDate: "2026-11-10", now: NOW, timeZone: "Asia/Bangkok", progress: rows });
    expect(plan).toEqual({ status: pace.status, daysBehind: pace.daysBehind, projectedFinish: pace.projectedFinish.kind === "date" ? pace.projectedFinish.date : null });
  });
});
