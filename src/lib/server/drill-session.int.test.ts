// @vitest-environment node
// What the weak-points list and the drill / retest pages read (docs/PROGRESS.md 3.1).
import { randomUUID } from "node:crypto";
import { sql as dsql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { attempts, progress } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { Lesson } from "@/lib/content/schema";
import { dictationLesson, phonemeDrillFixture } from "@/lib/drills/test-fixtures";
import { weaknessTag } from "@/lib/progress/weakness";
import { getDrillPage, getWeakPointsPage, getWeakPointsSummary, type DrillSessionContent } from "./drill-session";
import { NOW, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;
const YESTERDAY = new Date("2026-11-24T05:00:00Z");
const DICTATION = { angle: "exerciseType", key: "dictation" } as const;

const full = (day: number): Lesson => ({
  day, phase: 1, week: 1, type: "lesson", cefr: "A1", title: { en: "x", th: "ไทย" }, objectives: [{ en: "x", th: "ไทย" }], estimatedMinutes: 10,
  vocab: [], sections: dictationLesson(day, 20).lesson.sections,
});
const TH_FILE = phonemeDrillFixture(16, 8);
const content: DrillSessionContent = { getLesson: (d) => (d <= 2 ? full(d) : null), getVocab: () => null, getPhonemeDrill: (code) => (code === "th" ? TH_FILE : null) };
const lookups = { word: () => null, ipa: () => "θ" };

/** `n` lesson answers to dictations of day 1, `wrong` of them wrong, yesterday. */
async function lessonAnswers(n: number, wrong: number, tags: string[] = []) {
  await db.insert(attempts).values(Array.from({ length: n }, (_, i) => ({
    id: randomUUID(), userId, exerciseId: `d001-listen-0${(i % 9) + 1}`, day: 1, skill: "listening" as const, exerciseType: "dictation",
    correct: i >= wrong, score: i >= wrong ? 1 : 0, tags, source: "lesson" as const, attemptNo: 1, createdAt: new Date(YESTERDAY.getTime() - i * 60_000),
  })));
}

/** A retest session of 8 answers made today, `right` of them right. */
async function retestToday(right: number) {
  const sessionId = randomUUID();
  await db.insert(attempts).values(Array.from({ length: 8 }, (_, i) => ({
    id: randomUUID(), userId, exerciseId: `d002-listen-0${i + 1}`, day: 2, skill: "listening" as const, exerciseType: "dictation",
    correct: i < right, score: i < right ? 1 : 0, tags: [weaknessTag(DICTATION)], source: "retest" as const, sessionId, attemptNo: 1,
    createdAt: new Date(NOW.getTime() - (8 - i) * 60_000),
  })));
}

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 3);
  await db.execute(dsql`UPDATE profiles SET start_date = '2026-11-01' WHERE user_id = ${userId}`);
  await db.insert(progress).values([1, 2].map((day) => ({ userId, day, status: "done" as const, startedAt: YESTERDAY, completedAt: YESTERDAY, score: 0.5 })));
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("getWeakPointsPage", () => {
  it("lists the weak points with their Thai label and next step", async () => {
    await lessonAnswers(6, 4, ["phoneme:th"]);
    const page = await getWeakPointsPage(db, userId, NOW, content, lookups);
    expect(page.today).toBe("2026-11-25");
    const byKey = Object.fromEntries(page.points.map((p) => [p.key, p]));
    expect(byKey.dictation).toMatchObject({ status: "not_started", primary: "drill", note: null, label: { th: "เขียนตามคำบอก", en: null } });
    expect(byKey["phoneme:th"]).toMatchObject({ primary: "drill", note: null, label: { th: "เสียง θ", en: null } });
    expect(byKey.listening).toMatchObject({ status: "not_started", primary: "drill", label: { th: "ทักษะการฟัง", en: null } });
  });
});

describe("sound weak points (content/drills/phoneme-<code>.json)", () => {
  it("the list offers the drill of a sound that has a file, and says there is no sound drill yet for one without", async () => {
    await lessonAnswers(6, 4, ["phoneme:th", "phoneme:v"]);
    const page = await getWeakPointsPage(db, userId, NOW, content, lookups);
    const byKey = Object.fromEntries(page.points.map((p) => [p.key, p]));
    expect(byKey["phoneme:th"]).toMatchObject({ primary: "drill", note: null });
    expect(byKey["phoneme:v"]).toMatchObject({ primary: null, secondary: null, note: "sound" });
  });

  it("the drill and the retest pages play the file's items with its tip; a sound without a file is blocked as 'sound'", async () => {
    await lessonAnswers(6, 4, ["phoneme:th", "phoneme:v"]);
    const TH = { angle: "phoneme", key: "phoneme:th" } as const;
    const drill = await getDrillPage(db, userId, NOW, TH, "drill", content, lookups);
    const retest = await getDrillPage(db, userId, NOW, TH, "retest", content, lookups);
    if (drill.kind !== "ready" || retest.kind !== "ready") throw new Error("expected ready pages");
    const ids = new Set(TH_FILE.exercises.map((e) => e.id));
    expect([...drill.items, ...retest.items].every((i) => ids.has(i.id))).toBe(true);
    expect(retest.items).toHaveLength(8);
    expect(drill.explainTh).toBe(TH_FILE.tipTh);
    expect(drill.meta).toEqual({ weakness: "weakness:phoneme:th", date: "2026-11-25", round: 0 });
    expect(await getDrillPage(db, userId, NOW, { angle: "phoneme", key: "phoneme:v" }, "drill", content, lookups)).toMatchObject({ kind: "blocked", reason: "sound" });
  });
});

describe("a sound drill file that cannot be loaded", () => {
  it("leaves the list, the /practice summary and the drill page working, reading the file once per request", async () => {
    await lessonAnswers(6, 4, ["phoneme:th"]);
    let reads = 0;
    const broken: DrillSessionContent = { ...content, getPhonemeDrill: () => { reads += 1; throw new Error("broken file"); } };
    const page = await getWeakPointsPage(db, userId, NOW, broken, lookups);
    expect(page.points.find((p) => p.key === "phoneme:th")).toMatchObject({ primary: null, note: "sound" });
    expect(page.points.find((p) => p.key === "dictation")).toMatchObject({ primary: "drill" });
    expect(reads).toBe(1);
    reads = 0;
    const summary = await getWeakPointsSummary(db, userId, NOW, lookups, broken);
    expect(summary.points.find((p) => p.key === "phoneme:th")).toMatchObject({ note: "sound" });
    expect(reads).toBe(1);
    expect(await getDrillPage(db, userId, NOW, { angle: "phoneme", key: "phoneme:th" }, "drill", broken, lookups)).toMatchObject({ kind: "blocked", reason: "sound" });
  });
});

describe("getDrillPage", () => {
  it("a weak exercise type: today's drill (12 items) with the words it needs and the set it names", async () => {
    await lessonAnswers(6, 4);
    const page = await getDrillPage(db, userId, NOW, DICTATION, "drill", content, lookups);
    expect(page.kind).toBe("ready");
    if (page.kind !== "ready") return;
    expect(page.items).toHaveLength(12);
    expect(page.meta).toEqual({ weakness: weaknessTag(DICTATION), date: "2026-11-25", round: 0 });
    expect(page.before).toBeCloseTo(4 / 6, 1);
  });

  it("after a failed retest today, the next round has new items; when the lessons run out, nothing is offered", async () => {
    await lessonAnswers(6, 4);
    const first = await getDrillPage(db, userId, NOW, DICTATION, "drill", content, lookups);
    const firstRetest = await getDrillPage(db, userId, NOW, DICTATION, "retest", content, lookups);
    await retestToday(3);
    const second = await getDrillPage(db, userId, NOW, DICTATION, "drill", content, lookups);
    if (first.kind !== "ready" || firstRetest.kind !== "ready" || second.kind !== "ready") throw new Error("expected ready pages");
    expect(second.meta.round).toBe(1);
    const used = new Set([...first.items, ...firstRetest.items].map((i) => i.id));
    expect(second.items.some((i) => used.has(i.id))).toBe(false);
    await retestToday(3);
    expect(await getDrillPage(db, userId, NOW, DICTATION, "drill", content, lookups)).toMatchObject({ kind: "blocked", reason: "not_enough" }); // 40 items = 2 rounds
  });

  it("a retest passed today: retest again tomorrow", async () => {
    await lessonAnswers(6, 4);
    await retestToday(8);
    expect(await getDrillPage(db, userId, NOW, DICTATION, "retest", content, lookups)).toMatchObject({ kind: "blocked", reason: "tomorrow" });
  });

  it("a sound without a drill file, or something that is not weak now, offers nothing", async () => {
    await lessonAnswers(6, 4, ["phoneme:ae"]);
    expect(await getDrillPage(db, userId, NOW, { angle: "phoneme", key: "phoneme:ae" }, "drill", content, lookups)).toMatchObject({ kind: "blocked", reason: "sound" });
    expect(await getDrillPage(db, userId, NOW, { angle: "skill", key: "reading" }, "drill", content, lookups)).toMatchObject({ kind: "blocked", reason: "not_weak" });
  });

  it("a retest left midway today is resumed: same round, same session, the stored answers counted and not asked again", async () => {
    await lessonAnswers(6, 4);
    const first = await getDrillPage(db, userId, NOW, DICTATION, "retest", content, lookups);
    if (first.kind !== "ready") throw new Error("expected a ready page");
    expect(first.resume).toBeNull();
    const sessionId = randomUUID();
    await db.insert(attempts).values(first.items.slice(0, 3).map((it, i) => ({
      id: randomUUID(), userId, exerciseId: it.id, day: it.day, skill: "listening" as const, exerciseType: "dictation", correct: i > 0, score: i > 0 ? 1 : 0,
      tags: [weaknessTag(DICTATION)], source: "retest" as const, sessionId, attemptNo: 1, createdAt: new Date(NOW.getTime() - 60_000),
    })));
    const again = await getDrillPage(db, userId, NOW, DICTATION, "retest", content, lookups);
    if (again.kind !== "ready") throw new Error("expected a ready page");
    expect(again.meta.round).toBe(0);
    expect(again.items.map((i) => i.id)).toEqual(first.items.map((i) => i.id));
    expect(again.resume).toEqual({ sessionId, answered: first.items.slice(0, 3).map((it, i) => ({ exerciseId: it.id, score: i > 0 ? 1 : 0 })) });
  });

  it("a point that became weak only today: its drill is ready tomorrow", async () => {
    await db.insert(attempts).values(Array.from({ length: 6 }, (_, i) => ({
      id: randomUUID(), userId, exerciseId: `d001-listen-0${i + 1}`, day: 1, skill: "listening" as const, exerciseType: "dictation",
      correct: i >= 4, score: i >= 4 ? 1 : 0, tags: [], source: "lesson" as const, attemptNo: 1, createdAt: new Date(NOW.getTime() - (i + 1) * 60_000),
    })));
    expect(await getDrillPage(db, userId, NOW, DICTATION, "drill", content, lookups)).toMatchObject({ kind: "blocked", reason: "new_today" });
    const list = await getWeakPointsPage(db, userId, NOW, content, lookups);
    expect(list.points.find((p) => p.key === "dictation")).toMatchObject({ primary: null, note: "new_today" });
  });
});

describe("getWeakPointsSummary (the /practice card)", () => {
  it("lists the points, their status and today's recommendation without building any set", async () => {
    await lessonAnswers(6, 4);
    const summary = await getWeakPointsSummary(db, userId, NOW, lookups); // no content argument: it cannot build a set
    expect(summary.points.find((p) => p.key === "dictation")).toMatchObject({ status: "not_started", recommended: true, label: { th: "เขียนตามคำบอก", en: null } });
  });
});
