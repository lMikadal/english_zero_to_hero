// @vitest-environment node
// Points, level and jigsaw pieces as the screens show them (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์"), and the backfill
// migration that turns past study days into check-ins.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { activityDays, checkIns, jigsawPieces, jigsawSolved, progress, user } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { PictureMeta } from "@/lib/rewards/pictures";
import { finishDay, NOW, seedLocal } from "@/lib/server/test-helpers";
import { getRewards as getRewardsWith } from "./rewards";

/** Pictures 1 and 2 taught on day 1, picture 3 on day 3 (the real content/jigsaw/ is never read here). */
const PICTURES: PictureMeta[] = [{ n: 1, fromDay: 1 }, { n: 2, fromDay: 1 }, { n: 3, fromDay: 3 }];
const getRewards = (d: typeof db, who: string, now: Date, pictures: readonly PictureMeta[] = PICTURES) => getRewardsWith(d, who, now, pictures);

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
const buy = (picture: number, pieces: number[], cost = 4, who = userId) =>
  db.insert(jigsawPieces).values(pieces.map((piece) => ({ userId: who, picture, piece, id: randomUUID(), cost })));
const solve = (picture: number, piecesOpen: number, at = NOW, who = userId) =>
  db.insert(jigsawSolved).values({ userId: who, picture, id: randomUUID(), piecesOpen, solvedAt: at });
const done = (day: number) => db.insert(progress).values({ userId, day, status: "done", startedAt: NOW, completedAt: NOW });
const ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8];

describe("getRewards", () => {
  it("a new learner: no points, level 1, not checked in, no picture until day 1 is done", async () => {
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
      picture: { status: "finish_day", day: 1 },
      piecesOpen: [],
      solved: [],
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

  it("the current picture opens when its fromDay lesson is done; pieces open on it, in piece order", async () => {
    await done(1);
    await buy(1, [8, 0, 4]);
    const r = await getRewards(db, userId, NOW);
    expect(r.picture).toEqual({ status: "open", n: 1 });
    expect(r.piecesOpen).toEqual([0, 4, 8]);
    expect(r.solved).toEqual([]);
  });

  it("a solved picture is listed with when and how many pieces were open; the next one becomes current with no pieces", async () => {
    await done(1);
    await buy(1, [0, 1]);
    await solve(1, 2, new Date("2026-11-24T08:00:00Z"));
    const r = await getRewards(db, userId, NOW);
    expect(r.picture).toEqual({ status: "open", n: 2 });
    expect(r.piecesOpen).toEqual([]);
    expect(r.solved).toEqual([{ n: 1, piecesOpen: 2, solvedAt: "2026-11-24T08:00:00.000Z" }]);
    // spending on a solved picture still counts (balance means lifetime - every piece ever bought)
    expect([r.lifetime, r.spent, r.balance]).toEqual([5, 8, -3]);
  });

  it("no picture: finish_day names the lesson the next picture waits for; all_solved when every picture is solved", async () => {
    await done(1);
    await solve(1, 0);
    await solve(2, 9);
    let r = await getRewards(db, userId, NOW);
    expect([r.picture, r.piecesOpen]).toEqual([{ status: "finish_day", day: 3 }, []]);
    await done(3);
    await solve(3, 4);
    r = await getRewards(db, userId, NOW);
    expect(r.picture).toEqual({ status: "all_solved" });
    expect(r.solved.map((s) => s.n)).toEqual([1, 2, 3]);
  });

  it("only lessons that are done open a picture (in_progress does not)", async () => {
    await db.insert(progress).values({ userId, day: 1, status: "in_progress", startedAt: NOW });
    expect((await getRewards(db, userId, NOW)).picture).toEqual({ status: "finish_day", day: 1 });
  });

  it("an empty collection is all solved for now", async () => {
    await done(1);
    expect((await getRewards(db, userId, NOW, [])).picture).toEqual({ status: "all_solved" });
  });

  it("never counts another learner's rows", async () => {
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    await db.insert(progress).values({ userId: "other", day: 1, status: "done", startedAt: NOW, completedAt: NOW });
    await checkIn("2026-11-25", "button", "other");
    await buy(1, [0], 4, "other");
    await solve(1, 1, NOW, "other");
    await done(1);
    const r = await getRewards(db, userId, NOW);
    expect([r.lifetime, r.spent, r.checkedInToday, r.piecesOpen, r.solved, r.picture]).toEqual([5, 0, false, [], [], { status: "open", n: 1 }]);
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
