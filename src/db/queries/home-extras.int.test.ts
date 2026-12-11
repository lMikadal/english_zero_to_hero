// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { progress } from "@/db/schema";
import { checkpointContent, NOW, seedLocal } from "@/lib/server/test-helpers";
import { getHomeExtras } from "./home-extras";
import { getProgressPage, type ProgressPageContent } from "./progress-page";

const { sql, db } = connectTestDb();
let userId: string;
const DAY = 86_400_000;
const content: ProgressPageContent = { ...checkpointContent(), vocab: () => null, phonemeIpa: () => null };

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

const done = (day: number, score: number | null, daysAgo: number) =>
  db.insert(progress).values({ userId, day, status: "done", score, startedAt: new Date(NOW.getTime() - daysAgo * DAY - 60_000), completedAt: new Date(NOW.getTime() - daysAgo * DAY) });

describe("getHomeExtras", () => {
  it("a new learner: Pre-A1 and no latest score", async () => {
    expect(await getHomeExtras(db, userId, NOW, content)).toEqual({ level: "preA1", latestScore: null, finishedToday: null });
  });

  it("the latest score is the one of the lesson finished last, not of the highest day", async () => {
    await done(1, 0.5, 3);
    await done(3, 0.8, 2);
    await done(2, 0.94, 1); // finished last
    expect((await getHomeExtras(db, userId, NOW, content)).latestScore).toEqual({ day: 2, score: 0.94 });
  });

  it("skips lessons that are not done or have no score (nothing graded)", async () => {
    await done(1, 0.7, 2);
    await done(2, null, 1);
    await db.insert(progress).values({ userId, day: 3, status: "in_progress", score: 0.1, startedAt: NOW });
    expect((await getHomeExtras(db, userId, NOW, content)).latestScore).toEqual({ day: 1, score: 0.7 });
  });

  it("finishedToday: the lesson finished last, only when that was today in the learner's time zone (the home page's done state)", async () => {
    await done(1, 0.7, 1); // yesterday
    expect((await getHomeExtras(db, userId, NOW, content)).finishedToday).toBeNull();
    await done(2, null, 0); // today, with no score: still finished
    expect((await getHomeExtras(db, userId, NOW, content)).finishedToday).toBe(2);
  });

  it("shows the same level as the progress page", async () => {
    await done(1, 0.9, 1);
    const page = await getProgressPage(db, userId, NOW, content);
    expect((await getHomeExtras(db, userId, NOW, content)).level).toBe(page.cefr.level);
  });
});
