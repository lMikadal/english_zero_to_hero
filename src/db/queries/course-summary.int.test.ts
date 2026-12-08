// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { activityDays, checkpointResults, progress, streaks, user } from "@/db/schema";
import { checkpointContent, NOW, seedLocal } from "@/lib/server/test-helpers";
import { getCourseSummary } from "./course-summary";
import type { ProgressPageContent } from "./progress-page";

const { sql, db } = connectTestDb();
let userId: string;
const DAY = 86_400_000;
const content: ProgressPageContent = { ...checkpointContent(), vocab: (id) => (id === "v-cat" ? { word: "cat", oxford: { list: "3000", level: "A1" } } : null), phonemeIpa: () => null };

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

const done = (day: number, score: number | null, at: Date) => db.insert(progress).values({ userId, day, status: "done", score, startedAt: at, completedAt: at });

describe("getCourseSummary", () => {
  it("a new learner: nothing done, no average, no finish date", async () => {
    const s = await getCourseSummary(db, userId, NOW, content);
    expect(s).toEqual({
      startDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      finishedOn: null,
      courseComplete: false,
      lessonsDone: 0,
      totalLessons: 365,
      activeDays: 0,
      longestStreak: 0,
      averageScore: null,
      words: { known: 0, learned: 0 },
      checkpoints: { passed: 0, sat: 0, total: 12 },
      level: "preA1",
    });
  });

  it("counts finished lessons, every active day, the mean of the lesson scores, and the checkpoints sat and passed", async () => {
    await done(1, 0.5, new Date(NOW.getTime() - 3 * DAY));
    await done(2, 1, new Date(NOW.getTime() - 2 * DAY));
    await done(3, null, new Date(NOW.getTime() - DAY)); // nothing graded: not part of the mean
    await db.insert(progress).values({ userId, day: 4, status: "in_progress", score: 0, startedAt: NOW });
    await db.insert(activityDays).values(["2026-11-20", "2026-11-22", "2026-11-23", "2026-11-24"].map((localDate) => ({ userId, localDate })));
    await db.insert(streaks).values({ userId, current: 3, longest: 9, lastActiveDate: "2026-11-24" });
    await sql`INSERT INTO srs_cards (user_id, vocab_id, direction, stability, state) VALUES (${userId}, 'v-cat', 'en_th', 1, 2)`;
    const at = new Date(NOW.getTime() - DAY);
    for (const [afterDay, score] of [[30, 0.5], [30, 0.9], [60, 0.4]] as const) {
      await db.insert(checkpointResults).values({ id: randomUUID(), userId, afterDay, score, skills: [], startedAt: at, completedAt: at });
    }
    const s = await getCourseSummary(db, userId, NOW, content);
    expect(s).toMatchObject({
      lessonsDone: 3, activeDays: 4, longestStreak: 9, averageScore: 0.75, words: { known: 0, learned: 1 },
      checkpoints: { passed: 1, sat: 2, total: 12 }, courseComplete: false, finishedOn: null,
    });
  });

  it("when day 365 is done: complete, with the local date it was finished on", async () => {
    await done(365, 0.8, new Date("2026-11-24T18:30:00.000Z")); // 01:30 on the 25th in Bangkok
    const s = await getCourseSummary(db, userId, NOW, content);
    expect(s).toMatchObject({ courseComplete: true, finishedOn: "2026-11-25" });
  });

  it("reads nothing of another learner", async () => {
    await db.insert(user).values({ id: "other", name: "O", email: "o@example.com" });
    await db.insert(progress).values({ userId: "other", day: 1, status: "done", score: 1, startedAt: NOW, completedAt: NOW });
    await db.insert(activityDays).values({ userId: "other", localDate: "2026-11-25" });
    expect(await getCourseSummary(db, userId, NOW, content)).toMatchObject({ lessonsDone: 0, activeDays: 0 });
  });
});
