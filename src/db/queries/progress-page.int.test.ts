// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { activityDays, attempts, checkpointResults, progress, streaks, user } from "@/db/schema";
import { buildProgressHistory } from "@/lib/progress/history";
import { checkpointContent, NOW, seedLocal } from "@/lib/server/test-helpers";
import { getProgressPage, listActivityDays, type ProgressPageContent } from "./progress-page";

const { sql, db } = connectTestDb();
let userId: string;
const DAY = 86_400_000;

const WORDS: Record<string, { word: string; oxford: { list: "3000" | "5000"; level: string } }> = {
  "v-cat": { word: "cat", oxford: { list: "3000", level: "A1" } },
  "v-idea": { word: "idea", oxford: { list: "3000", level: "A2" } },
};
const content: ProgressPageContent = {
  ...checkpointContent(),
  vocab: (id) => WORDS[id] ?? null,
  phonemeIpa: (code) => (code === "dh" ? "/ð/" : null),
};

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

async function card(vocabId: string, direction: "en_th" | "th_en", stability: number) {
  await sql`INSERT INTO srs_cards (user_id, vocab_id, direction, stability, state) VALUES (${userId}, ${vocabId}, ${direction}, ${stability}, 2)`;
}
async function review(vocabId: string, direction: "en_th" | "th_en", rating: number, at: Date) {
  await sql`INSERT INTO srs_reviews (user_id, vocab_id, direction, rating, reviewed_at, state_before, state_after)
            VALUES (${userId}, ${vocabId}, ${direction}, ${rating}, ${at.toISOString()}, '{"state":2}'::jsonb, '{"state":2}'::jsonb)`;
}

describe("getProgressPage", () => {
  it("a new learner: Pre-A1 at 0%, no words, nothing done, no tests, no weak points", async () => {
    expect(await getProgressPage(db, userId, NOW, content)).toEqual({
      cefr: { level: "preA1", next: { level: "A1", checkpointDay: 60, minKnownWords: 310 }, percentToNext: 0 },
      words: { known: 0, learned: 0, byLevel: [] },
      plan: { done: 0, total: 365, status: "on_track", daysBehind: 0, projectedFinish: null, courseComplete: false },
      streak: { current: 0, longest: 0 },
      checkpoints: [],
      weakPoints: [],
      history: buildProgressHistory({ now: NOW, timeZone: null, activeDates: [], progress: [], attempts: [], cards: [], isWord: () => true }),
    });
  });

  it("reads cards, reviews, progress, checkpoint results, streak and attempts of the learner", async () => {
    // words: cat known (both directions >= 21 days, last reviews recalled), idea only learning
    await card("v-cat", "en_th", 30);
    await card("v-cat", "th_en", 30);
    await card("v-idea", "en_th", 1);
    await review("v-cat", "en_th", 3, new Date(NOW.getTime() - DAY));
    await review("v-cat", "th_en", 4, new Date(NOW.getTime() - DAY));
    // days 1..30 done over the last 30 days, then checkpoint 30 sat twice
    await db.insert(progress).values(
      Array.from({ length: 30 }, (_, i) => ({ userId, day: i + 1, status: "done" as const, score: 1, startedAt: new Date(NOW.getTime() - (30 - i) * DAY), completedAt: new Date(NOW.getTime() - (30 - i) * DAY) })),
    );
    for (const score of [0.6, 0.85]) {
      await db.insert(checkpointResults).values({ id: randomUUID(), userId, afterDay: 30, score, skills: [], startedAt: new Date(NOW.getTime() - DAY), completedAt: new Date(NOW.getTime() - DAY) });
    }
    await db.insert(streaks).values({ userId, current: 5, longest: 8, lastActiveDate: "2026-11-24" });
    // five wrong dictation answers on /ð/ yesterday: weak for the sound, the type and the skill
    await db.insert(attempts).values(
      Array.from({ length: 5 }, (_, i) => ({
        userId, exerciseId: `d030-listen-0${i + 1}`, day: 30, skill: "listening" as const, exerciseType: "dictation",
        correct: false, score: 0, tags: ["phoneme:dh", "vocab:v-cat"], source: "lesson" as const, attemptNo: 1, createdAt: new Date(NOW.getTime() - DAY),
      })),
    );

    const page = await getProgressPage(db, userId, NOW, content);
    expect(page.words).toEqual({ known: 1, learned: 2, byLevel: [{ level: "A1", known: 1, learned: 1 }, { level: "A2", known: 0, learned: 1 }] });
    // checkpoint 30 is not a CEFR step; towards A1: words 1/310 = 0%, lessons 30/60 = 50% -> 0
    expect(page.cefr).toEqual({ level: "preA1", next: { level: "A1", checkpointDay: 60, minKnownWords: 310 }, percentToNext: 0 });
    expect(page.plan).toMatchObject({ done: 30, total: 365, courseComplete: false });
    expect(page.streak).toEqual({ current: 5, longest: 8 });
    expect(page.checkpoints).toEqual([{ afterDay: 30, best: 0.85, passed: true, sittings: 2 }]);
    expect(page.weakPoints).toEqual([
      { angle: "phoneme", key: "phoneme:dh", label: { th: "เสียง /ð/", en: null }, errorRate: 1 },
      { angle: "vocab", key: "vocab:v-cat", label: { th: "คำว่า", en: "cat" }, errorRate: 1 },
      { angle: "exerciseType", key: "dictation", label: { th: "เขียนตามคำบอก", en: null }, errorRate: 1 },
      { angle: "skill", key: "listening", label: { th: "ทักษะการฟัง", en: null }, errorRate: 1 },
    ]);
  });

  it("a stored result whose checkpoint file is missing still appears in the list (list and level use the same rows)", async () => {
    const at = new Date(NOW.getTime() - DAY);
    await db.insert(checkpointResults).values({ id: randomUUID(), userId, afterDay: 60, score: 0.9, skills: [], startedAt: at, completedAt: at });
    const page = await getProgressPage(db, userId, NOW, content); // content has a file for day 30 only
    expect(page.checkpoints).toEqual([{ afterDay: 60, best: 0.9, passed: true, sittings: 1 }]);
  });

  it("reads nothing of another learner", async () => {
    await db.insert(user).values({ id: "other", name: "O", email: "o@example.com" });
    await sql`INSERT INTO srs_cards (user_id, vocab_id, direction, stability, state) VALUES ('other', 'v-cat', 'en_th', 1, 2)`;
    await db.insert(progress).values({ userId: "other", day: 1, status: "done", score: 1, startedAt: NOW, completedAt: NOW });
    await db.insert(streaks).values({ userId: "other", current: 3, longest: 3, lastActiveDate: "2026-11-25" });
    const page = await getProgressPage(db, userId, NOW, content);
    expect(page).toMatchObject({ words: { learned: 0 }, plan: { done: 0 }, streak: { current: 0, longest: 0 } });
  });

  describe("history (the charts)", () => {
    // NOW is Wednesday 25 Nov 2026, 17:00 in Bangkok: the 8-week grid starts Monday 5 Oct, the 12 weeks Monday 7 Sep
    it("reads only the learner's activity days inside the grid (the query is bounded by the grid's dates)", async () => {
      await db.insert(user).values({ id: "other", name: "O", email: "o@example.com" });
      await db.insert(activityDays).values([
        { userId, localDate: "2026-10-04" },
        { userId, localDate: "2026-10-05" },
        { userId, localDate: "2026-11-25", source: "review" },
        { userId, localDate: "2026-11-26" },
        { userId: "other", localDate: "2026-11-24" },
      ]);
      expect(await listActivityDays(db, userId, "2026-10-05", "2026-11-25")).toEqual(["2026-10-05", "2026-11-25"]);
      const page = await getProgressPage(db, userId, NOW, content);
      expect(page.history.activity).toMatchObject({ today: "2026-11-25", activeDays: 2, elapsedDays: 52 });
      expect(page.history.activity.weeks[0].start).toBe("2026-10-05");
    });

    it("builds the weekly lesson score, the skill windows and the cumulative words from the rows the page already reads", async () => {
      const at = (days: number) => new Date(NOW.getTime() - days * DAY);
      await db.insert(progress).values([
        { userId, day: 1, status: "done", score: 0.6, startedAt: at(2), completedAt: at(2) }, // Mon 23 Nov
        { userId, day: 2, status: "done", score: 0.8, startedAt: at(1), completedAt: at(1) }, // Tue 24 Nov
        { userId, day: 3, status: "done", score: 1, startedAt: at(3), completedAt: at(3) }, // Sun 22 Nov: the week before
      ]);
      await db.insert(attempts).values(
        Array.from({ length: 5 }, (_, i) => ({
          userId, exerciseId: `d002-listen-0${i + 1}`, day: 2, skill: "listening" as const, exerciseType: "listen_choose",
          correct: i < 4, score: i < 4 ? 1 : 0, tags: [], source: "lesson" as const, attemptNo: 1, createdAt: at(1),
        })),
      );
      await sql`INSERT INTO srs_cards (user_id, vocab_id, direction, state, created_at) VALUES
        (${userId}, 'v-cat', 'en_th', 2, ${at(30).toISOString()}),
        (${userId}, 'v-cat', 'th_en', 2, ${at(1).toISOString()}),
        (${userId}, 'v-idea', 'en_th', 2, ${at(1).toISOString()}),
        (${userId}, 'v-unknown', 'en_th', 2, ${at(1).toISOString()})`;

      const { history } = await getProgressPage(db, userId, NOW, content);
      expect(history.lessonScores[11]).toEqual({ weekStart: "2026-11-23", average: 0.7, lessons: 2 });
      expect(history.lessonScores[10]).toEqual({ weekStart: "2026-11-16", average: 1, lessons: 1 });
      expect(history.skills.find((s) => s.skill === "listening")).toEqual({
        skill: "listening", current: { graded: 5, share: 0.8 }, previous: { graded: 0, share: null },
      });
      // v-unknown is not in content/: the last point equals the words card's "เรียนแล้ว"
      expect(history.words).toMatchObject({ total: 2, before: 0 });
      expect(history.words.weeks.slice(-2)).toEqual([{ weekStart: "2026-11-16", total: 1 }, { weekStart: "2026-11-23", total: 2 }]);
    });
  });
});
