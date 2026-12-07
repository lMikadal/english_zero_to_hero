// @vitest-environment node
// Every completion API returns the streak the home page would show (displayedStreak: 0 once a whole day was missed),
// never the stored run as it is (docs/PLAN.md "streak แบบดิบ").
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getLearnerHome } from "@/db/queries/home";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { CompleteLessonResponse, CompletePracticeResponse } from "@/lib/attempts/contract";
import type { CompleteReviewResponse } from "@/lib/srs/contract";
import { handleCompleteLesson } from "./complete-handler";
import { handleCompletePractice } from "./practice-complete-handler";
import { handleCompleteReview } from "./review-complete-handler";
import { finishDay, NOW, PRACTICE_SESSION, REVIEW_SESSION, SESSION, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

// day 1 was finished on 25 Nov (Bangkok); three days later the run has lapsed on the home page
const LATER = new Date(NOW.getTime() + 3 * 86_400_000);
const homeStreak = async () => (await getLearnerHome(db, userId, LATER)).streak;

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
  await finishDay(db, userId, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("the streak in a completion response is the one the home page shows", () => {
  it("re-finishing an old lesson (already done, does not count for today) three days later", async () => {
    const r = await handleCompleteLesson({ day: 1, sessionId: SESSION, completedAt: LATER.toISOString() }, { db, userId, now: LATER });
    expect(r.status).toBe(200);
    const streak = (r.body as CompleteLessonResponse).streak;
    expect(await homeStreak()).toEqual({ current: 0, longest: 1 });
    expect(streak).toEqual(await homeStreak());
  });

  it("a lesson completion that syncs late for a past day", async () => {
    await seedLocal(db, 2);
    const r = await handleCompleteLesson({ day: 2, sessionId: SESSION, completedAt: NOW.toISOString() }, { db, userId, now: LATER });
    expect(r.status).toBe(200);
    expect((r.body as CompleteLessonResponse).streak).toEqual(await homeStreak());
  });

  it("a practice replay that does not count for the streak", async () => {
    const r = await handleCompletePractice(
      { kind: "replay", day: 1, skill: "listening", sessionId: PRACTICE_SESSION, completedAt: LATER.toISOString() },
      { db, userId, now: LATER },
    );
    expect(r.status).toBe(200);
    const body = r.body as CompletePracticeResponse;
    expect(body.countedForStreak).toBe(false);
    expect(body.streak).toEqual(await homeStreak());
  });

  it("a review session that does not count for the streak", async () => {
    const start = new Date(LATER.getTime() - 600_000);
    const r = await handleCompleteReview(
      { sessionId: REVIEW_SESSION, startedAt: start.toISOString(), completedAt: LATER.toISOString() },
      { db, userId, now: LATER },
    );
    expect(r.status).toBe(200);
    const body = r.body as CompleteReviewResponse;
    expect(body.countedForStreak).toBe(false);
    expect(body.streak).toEqual(await homeStreak());
  });
});
