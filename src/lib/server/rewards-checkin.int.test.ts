// @vitest-environment node
// POST /api/rewards/check-in: one check-in (1 point) per local date in the learner's zone; never touches the streak
// (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์", docs/FEATURE_MAP.md).
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { activityDays, checkIns, profiles, streaks, user } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { CheckInResponse } from "@/lib/rewards/contract";
import { handleCheckIn } from "./rewards-handler";
import { NOW, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const body = (checkedInAt: Date | string = new Date(NOW.getTime() - 60_000), id: string = randomUUID()) => ({
  id,
  checkedInAt: typeof checkedInAt === "string" ? checkedInAt : checkedInAt.toISOString(),
});
const checkIn = (b: unknown, now = NOW) => handleCheckIn(b, { db, userId, now });
const ok = (r: Awaited<ReturnType<typeof checkIn>>): CheckInResponse => {
  if (r.status !== 200) throw new Error(`expected 200, got ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};
const rows = () => db.select().from(checkIns).where(eq(checkIns.userId, userId)).orderBy(checkIns.localDate);

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1); // profile start date 2026-11-25, Asia/Bangkok
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("POST /api/rewards/check-in", () => {
  it("checks in on today's local date: one row, one point", async () => {
    const b = body();
    expect(await checkIn(b)).toEqual({ status: 200, body: { localDate: "2026-11-25", created: true, rewards: { balance: 1, lifetime: 1, level: 1 } } });
    const [row] = await rows();
    expect(row).toMatchObject({ id: b.id, localDate: "2026-11-25", source: "button", checkedInAt: new Date(b.checkedInAt) });
  });

  it("the same local date again (a new id) answers created:false and writes nothing", async () => {
    ok(await checkIn(body()));
    expect(await checkIn(body(new Date(NOW.getTime() - 1000)))).toEqual({
      status: 200,
      body: { localDate: "2026-11-25", created: false, rewards: { balance: 1, lifetime: 1, level: 1 } },
    });
    expect(await rows()).toHaveLength(1);
  });

  it("a resend with the same id gives the stored date, created:false, even when it arrives the next day", async () => {
    const b = body();
    ok(await checkIn(b));
    expect(ok(await checkIn(b))).toEqual({ localDate: "2026-11-25", created: false, rewards: { balance: 1, lifetime: 1, level: 1 } });
    const tomorrow = new Date(NOW.getTime() + 86_400_000);
    expect(ok(await checkIn(b, tomorrow))).toMatchObject({ localDate: "2026-11-25", created: false });
    expect(await rows()).toHaveLength(1);
  });

  it("the same id on another date of this learner answers with the date it was stored for (the request was already handled)", async () => {
    const b = body();
    ok(await checkIn(b));
    // the device clock of the resend says the next day (a buggy client reusing an id): nothing new is written
    const later = new Date(NOW.getTime() + 86_400_000);
    expect(ok(await checkIn(body(later, b.id), later))).toEqual({ localDate: "2026-11-25", created: false, rewards: { balance: 1, lifetime: 1, level: 1 } });
    expect(await rows()).toHaveLength(1);
  });

  it("an id that belongs to another learner's check-in is 409 id_conflict, not a 500, and writes nothing", async () => {
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    const id = randomUUID();
    await db.insert(checkIns).values({ userId: "other", localDate: "2026-11-20", id, checkedInAt: NOW, source: "button" });
    expect(await checkIn(body(undefined, id))).toEqual({ status: 409, body: { error: "id_conflict" } });
    expect(await rows()).toEqual([]);
  });

  it("late sync across midnight: a check-in made at 23:50 counts for that date, and the new day can check in too", async () => {
    const before = new Date("2026-11-25T16:50:00Z"); // 23:50 on 25 Nov in Bangkok
    const after = new Date("2026-11-25T17:10:00Z"); // 00:10 on 26 Nov
    expect(ok(await checkIn(body(before), after))).toMatchObject({ localDate: "2026-11-25", created: true });
    expect(ok(await checkIn(body(after), after))).toEqual({ localDate: "2026-11-26", created: true, rewards: { balance: 2, lifetime: 2, level: 1 } });
    expect((await rows()).map((r) => r.localDate)).toEqual(["2026-11-25", "2026-11-26"]);
  });

  it("the local date is taken in the learner's time zone", async () => {
    await db.update(profiles).set({ timezone: "America/New_York", startDate: "2026-11-01" }).where(eq(profiles.userId, userId));
    // 03:00 UTC on 25 Nov is 22:00 on 24 Nov in New York
    expect(ok(await checkIn(body("2026-11-25T03:00:00Z")))).toMatchObject({ localDate: "2026-11-24", created: true });
  });

  it("an unknown zone falls back to Bangkok", async () => {
    await db.update(profiles).set({ timezone: "Not/AZone" }).where(eq(profiles.userId, userId));
    expect(ok(await checkIn(body("2026-11-25T03:00:00Z")))).toMatchObject({ localDate: "2026-11-25" });
  });

  it("a clock in the future is clamped to now", async () => {
    const b = body(new Date(NOW.getTime() + 3 * 86_400_000));
    expect(ok(await checkIn(b))).toMatchObject({ localDate: "2026-11-25", created: true });
    expect((await rows())[0].checkedInAt).toEqual(NOW);
  });

  it("a clock older than 30 days is raised to the floor (now - 30 days)", async () => {
    await db.update(profiles).set({ startDate: "2026-01-01" }).where(eq(profiles.userId, userId));
    const floor = new Date(NOW.getTime() - 30 * 86_400_000); // 2026-10-26T10:00Z = 17:00 on 26 Oct in Bangkok
    expect(ok(await checkIn(body(new Date(NOW.getTime() - 60 * 86_400_000))))).toMatchObject({ localDate: "2026-10-26", created: true });
    expect((await rows())[0].checkedInAt).toEqual(floor);
  });

  it("a clock before the profile's start date is raised to the start (no check-in before the course began)", async () => {
    expect(ok(await checkIn(body(new Date(NOW.getTime() - 5 * 86_400_000))))).toMatchObject({ localDate: "2026-11-25", created: true });
  });

  it("never touches the streak or the study days", async () => {
    ok(await checkIn(body()));
    expect(await db.select().from(streaks).where(eq(streaks.userId, userId))).toEqual([]);
    expect(await db.select().from(activityDays).where(eq(activityDays.userId, userId))).toEqual([]);
  });

  it.each([
    ["no id", { checkedInAt: NOW.toISOString() }],
    ["not a uuid", { id: "abc", checkedInAt: NOW.toISOString() }],
    ["a date only", { id: randomUUID(), checkedInAt: "2026-11-25" }],
    ["an extra field", { id: randomUUID(), checkedInAt: NOW.toISOString(), localDate: "2026-11-01" }],
    ["not an object", "check in"],
  ])("400 invalid_body for %s, nothing written", async (_, b) => {
    expect(await checkIn(b)).toEqual({ status: 400, body: { error: "invalid_body" } });
    expect(await rows()).toEqual([]);
  });

  it("two check-ins of the same date at the same moment: one created, the other created:false, no error", async () => {
    const [a, b] = await Promise.all([checkIn(body()), checkIn(body())]);
    expect([ok(a).created, ok(b).created].sort()).toEqual([false, true]);
    expect(await rows()).toHaveLength(1);
  });
});
