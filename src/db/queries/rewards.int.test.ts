// @vitest-environment node
// Points, level and jigsaw pieces as the screens show them (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์"), and the backfill
// migration that turns past study days into check-ins.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { activityDays, checkIns, jigsawPieces, progress, user } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { finishDay, NOW, seedLocal } from "@/lib/server/test-helpers";
import { getRewards } from "./rewards";

const { sql, db } = connectTestDb();
let userId: string;

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

const checkIn = (localDate: string, source: "button" | "backfill" = "button", who = userId) =>
  db.insert(checkIns).values({ userId: who, localDate, id: randomUUID(), checkedInAt: new Date(`${localDate}T01:00:00Z`), source });
const buy = (week: number, pieces: number[], cost = 4, who = userId) =>
  db.insert(jigsawPieces).values(pieces.map((piece) => ({ userId: who, week, piece, id: randomUUID(), cost })));
const done = (day: number) => db.insert(progress).values({ userId, day, status: "done", startedAt: NOW, completedAt: NOW });
const ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8];

describe("getRewards", () => {
  it("a new learner: no points, level 1, not checked in, working on picture 1", async () => {
    expect(await getRewards(db, userId, NOW)).toEqual({
      lifetime: 0,
      lessonPoints: 0,
      checkInPoints: 0,
      spent: 0,
      balance: 0,
      level: 1,
      progress: { level: 1, levelStart: 0, nextLevelAt: 10, intoLevel: 0, toNext: 10 },
      today: "2026-11-25",
      checkedInToday: false,
      piecesByWeek: {},
      completeWeeks: [],
      currentPicture: { week: 1, unlocked: true },
    });
  });

  it("a lesson finished through the real completion handler is worth 5 points, with no extra write", async () => {
    await finishDay(db, userId, 1);
    const r = await getRewards(db, userId, NOW);
    expect([r.lessonPoints, r.lifetime, r.balance]).toEqual([5, 5, 5]);
    // derived from progress: the completion wrote no check-in and no piece (its activity_days row is the streak's, not a check-in)
    expect(await db.select().from(checkIns)).toHaveLength(0);
    expect(await db.select().from(jigsawPieces)).toHaveLength(0);
    expect(await db.select().from(activityDays)).toHaveLength(1);
  });

  it("counts only lessons that are done", async () => {
    await done(1);
    await done(2);
    await done(3);
    await db.insert(progress).values({ userId, day: 4, status: "in_progress", startedAt: NOW });
    await db.insert(progress).values({ userId, day: 5 });
    expect((await getRewards(db, userId, NOW)).lessonPoints).toBe(15);
  });

  it("counts every check-in row, from the button and from the backfill, 1 point each", async () => {
    await checkIn("2026-11-20", "backfill");
    await checkIn("2026-11-21", "backfill");
    await checkIn("2026-11-24");
    const r = await getRewards(db, userId, NOW);
    expect([r.checkInPoints, r.lifetime]).toEqual([3, 3]);
  });

  it("spent is the sum of the stored costs (frozen at purchase); balance = lifetime - spent", async () => {
    for (let d = 1; d <= 4; d++) await done(d); // 20
    await checkIn("2026-11-24"); // 21
    await buy(1, [0, 1, 2]); // 12
    await buy(1, [3], 3); // a piece bought when the price was different keeps its own cost
    const r = await getRewards(db, userId, NOW);
    expect([r.lifetime, r.spent, r.balance]).toEqual([21, 15, 6]);
  });

  it("level boundaries: 9 points is level 1, 10 is level 2; spending never lowers the level", async () => {
    await done(1);
    for (const d of ["2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24"]) await checkIn(d);
    let r = await getRewards(db, userId, NOW);
    expect([r.lifetime, r.level, r.progress.toNext]).toEqual([9, 1, 1]);
    await checkIn("2026-11-25");
    r = await getRewards(db, userId, NOW);
    expect([r.lifetime, r.level]).toEqual([10, 2]);
    expect(r.progress).toEqual({ level: 2, levelStart: 10, nextLevelAt: 28, intoLevel: 0, toNext: 18 });
    await buy(1, [0, 1]);
    r = await getRewards(db, userId, NOW);
    expect([r.lifetime, r.balance, r.level]).toEqual([10, 2, 2]);
  });

  it("checkedInToday looks at the learner's local date, not UTC", async () => {
    // 20:00 UTC on 25 Nov is 03:00 on 26 Nov in Bangkok
    const lateUtc = new Date("2026-11-25T20:00:00Z");
    await checkIn("2026-11-25");
    let r = await getRewards(db, userId, lateUtc);
    expect([r.today, r.checkedInToday]).toEqual(["2026-11-26", false]);
    await checkIn("2026-11-26");
    r = await getRewards(db, userId, lateUtc);
    expect(r.checkedInToday).toBe(true);
    expect((await getRewards(db, userId, NOW)).checkedInToday).toBe(true);
  });

  it("pieces owned by week, complete pictures, and the current picture per the unlock rule", async () => {
    await buy(1, [8, 0, 4, 2, 6, 1, 3, 5, 7]);
    await buy(2, [4, 0]);
    let r = await getRewards(db, userId, NOW); // current day 1: picture 2 is not open yet
    expect(r.piecesByWeek).toEqual({ 1: ALL, 2: [0, 4] });
    expect(r.completeWeeks).toEqual([1]);
    expect(r.currentPicture).toEqual({ week: 2, unlocked: false });
    await seedLocal(db, 8);
    r = await getRewards(db, userId, NOW);
    expect(r.currentPicture).toEqual({ week: 2, unlocked: true });
  });

  it("never counts another learner's rows", async () => {
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    await db.insert(progress).values({ userId: "other", day: 1, status: "done", startedAt: NOW, completedAt: NOW });
    await checkIn("2026-11-25", "button", "other");
    await buy(1, [0], 4, "other");
    const r = await getRewards(db, userId, NOW);
    expect([r.lifetime, r.spent, r.checkedInToday, r.piecesByWeek]).toEqual([0, 0, false, {}]);
  });
});

// The backfill is a migration file: these tests run THAT file's SQL (not a copy) against rows set up here. Global setup has
// already applied it once to an empty database, as part of the normal migrations.
describe("backfill migration: past study days become check-ins", () => {
  const dir = path.join(import.meta.dirname, "..", "migrations");
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}_rewards_backfill\.sql$/.test(f));
  const runBackfill = async () => {
    const text = fs.readFileSync(path.join(dir, files[0]), "utf8");
    for (const statement of text.split("--> statement-breakpoint")) if (statement.trim()) await sql.unsafe(statement);
  };

  it("is one migration file, listed in the journal", () => {
    expect(files).toHaveLength(1);
    const journal = JSON.parse(fs.readFileSync(path.join(dir, "meta", "_journal.json"), "utf8")) as { entries: Array<{ tag: string }> };
    expect(journal.entries.map((e) => e.tag)).toContain(files[0].replace(/\.sql$/, ""));
  });

  it("grants each activity date once, as a backfill check-in at that date, and is safe to run twice", async () => {
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    await db.insert(activityDays).values([
      { userId, localDate: "2026-11-20", source: "lesson" },
      { userId, localDate: "2026-11-21", source: "review" },
      { userId, localDate: "2026-11-23", source: "practice" },
      { userId: "other", localDate: "2026-11-20", source: "checkpoint" },
    ]);
    // a date that already has a button check-in keeps it (no second row, no second point)
    await checkIn("2026-11-23", "button");

    await runBackfill();
    await runBackfill();

    const rows = await db.select().from(checkIns);
    const key = (r: { userId: string; localDate: string; source: string }) => `${r.userId === userId ? "me" : r.userId} ${r.localDate} ${r.source}`;
    expect(rows.map(key).sort()).toEqual(["me 2026-11-20 backfill", "me 2026-11-21 backfill", "me 2026-11-23 button", "other 2026-11-20 backfill"]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(4);
    const backfilled = rows.find((r) => r.userId === userId && r.localDate === "2026-11-21");
    expect(backfilled?.checkedInAt.toISOString()).toBe(new Date("2026-11-21T00:00:00Z").toISOString());
    expect((await getRewards(db, userId, NOW)).checkInPoints).toBe(3);
  });

  it("does nothing when there is no activity", async () => {
    await runBackfill();
    expect(await db.select().from(checkIns)).toHaveLength(0);
  });
});
