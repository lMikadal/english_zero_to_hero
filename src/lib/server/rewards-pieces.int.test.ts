// @vitest-environment node
// POST /api/rewards/pieces: buy one jigsaw piece with points, in one transaction that locks the profile row first
// (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์", docs/FEATURE_MAP.md).
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkIns, jigsawPieces, profiles, progress, user } from "@/db/schema";
import { cleanDatabase, connectTestDb, testDatabaseUrl } from "@/db/test-utils";
import { PIECE_COST } from "@/lib/rewards/config";
import type { PieceResponse } from "@/lib/rewards/contract";
import { handleBuyPiece, type PictureSource } from "./rewards-handler";
import { NOW, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

/** Pictures exist for weeks 1 and 2 only (the real content/jigsaw/ is never read here). */
const pictures: PictureSource = { hasPicture: (week) => week <= 2 };
const body = (week: number, piece: number, id: string = randomUUID()) => ({ id, week, piece });
const buy = (b: unknown, src: PictureSource = pictures, now = NOW) => handleBuyPiece(b, { db, userId, now, pictures: src });
const ok = (r: Awaited<ReturnType<typeof buy>>): PieceResponse => {
  if (r.status !== 200) throw new Error(`expected 200, got ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};
const owned = () => db.select().from(jigsawPieces).where(eq(jigsawPieces.userId, userId)).orderBy(jigsawPieces.week, jigsawPieces.piece);

/** `n` points from check-ins on distinct past dates. */
const givePoints = async (n: number) => {
  if (n === 0) return;
  await db.insert(checkIns).values(
    Array.from({ length: n }, (_, i) => ({ userId, localDate: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), id: randomUUID(), checkedInAt: NOW, source: "backfill" as const })),
  );
};
/** Pieces owned without going through the handler (cost as stored at that time). */
const own = (week: number, pieces: number[], cost = PIECE_COST) =>
  db.insert(jigsawPieces).values(pieces.map((piece) => ({ userId, week, piece, id: randomUUID(), cost })));
const setDay = (day: number) => db.update(profiles).set({ currentDay: day }).where(eq(profiles.userId, userId));

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("POST /api/rewards/pieces", () => {
  it("buys a piece: one row with the price frozen on it, the balance drops by the price", async () => {
    await givePoints(5);
    const b = body(1, 4);
    expect(await buy(b)).toEqual({
      status: 200,
      body: { status: "created", week: 1, piece: 4, pictureComplete: false, rewards: { balance: 1, lifetime: 5, level: 1 } },
    });
    const [row] = await owned();
    expect(row).toMatchObject({ id: b.id, week: 1, piece: 4, cost: PIECE_COST });
  });

  it("lesson points count: 1 finished lesson (5 points) buys a piece", async () => {
    await db.insert(progress).values({ userId, day: 1, status: "done", startedAt: NOW, completedAt: NOW });
    expect(ok(await buy(body(1, 0)))).toMatchObject({ status: "created", rewards: { balance: 1, lifetime: 5 } });
  });

  it("the balance uses the cost frozen on each earlier row, not today's price", async () => {
    await givePoints(5);
    await own(1, [0], 1); // bought when a piece cost 1
    expect(ok(await buy(body(1, 1)))).toMatchObject({ status: "created", rewards: { balance: 0, lifetime: 5 } });
    expect((await owned()).map((r) => r.cost)).toEqual([1, PIECE_COST]);
  });

  it("409 insufficient_points when the balance is below the price; nothing written", async () => {
    await givePoints(3);
    expect(await buy(body(1, 0))).toEqual({ status: 409, body: { error: "insufficient_points" } });
    expect(await owned()).toEqual([]);
  });

  it("insufficient after spending: 8 points buy two pieces, the third is refused", async () => {
    await givePoints(8);
    ok(await buy(body(1, 0)));
    ok(await buy(body(1, 1)));
    expect(await buy(body(1, 2))).toEqual({ status: 409, body: { error: "insufficient_points" } });
    expect(await owned()).toHaveLength(2);
  });

  it("an owned piece bought again with a new id is 200 duplicate, no charge, even with no points left", async () => {
    await givePoints(4);
    ok(await buy(body(1, 3)));
    expect(await buy(body(1, 3))).toEqual({
      status: 200,
      body: { status: "duplicate", week: 1, piece: 3, pictureComplete: false, rewards: { balance: 0, lifetime: 4, level: 1 } },
    });
    expect(await owned()).toHaveLength(1);
  });

  it("a resend with the same id is duplicate with no second charge, even if the picture file has gone since", async () => {
    await givePoints(8);
    const b = body(1, 3);
    ok(await buy(b));
    expect(ok(await buy(b))).toEqual({ status: "duplicate", week: 1, piece: 3, pictureComplete: false, rewards: { balance: 4, lifetime: 8, level: 1 } });
    expect(ok(await buy(b, { hasPicture: () => false }))).toMatchObject({ status: "duplicate", week: 1, piece: 3 });
    expect(await owned()).toHaveLength(1);
  });

  it("the same id sent for another piece answers for the piece it was stored for (the request was already handled)", async () => {
    await givePoints(8);
    const b = body(1, 3);
    ok(await buy(b));
    expect(ok(await buy(body(1, 5, b.id)))).toMatchObject({ status: "duplicate", week: 1, piece: 3, rewards: { balance: 4 } });
    expect((await owned()).map((r) => r.piece)).toEqual([3]);
  });

  it("an id that belongs to another learner's piece is 409 id_conflict, not a 500, and charges nothing", async () => {
    await givePoints(4);
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    const id = randomUUID();
    await db.insert(jigsawPieces).values({ userId: "other", week: 1, piece: 0, id, cost: PIECE_COST });
    expect(await buy(body(1, 0, id))).toEqual({ status: 409, body: { error: "id_conflict" } });
    expect(await owned()).toEqual([]);
  });

  it("409 no_picture when the week has no picture file, before anything else (even with points)", async () => {
    await givePoints(40);
    expect(await buy(body(1, 0), { hasPicture: () => false })).toEqual({ status: 409, body: { error: "no_picture" } });
    expect(await buy(body(3, 0))).toEqual({ status: 409, body: { error: "no_picture" } });
    expect(await owned()).toEqual([]);
  });

  it("a picture file that cannot be read is an error (a 500 the queue retries), never no_picture: the purchase must not be dropped", async () => {
    await givePoints(4);
    const broken: PictureSource = { hasPicture: () => { throw new Error("bad json"); } };
    await expect(buy(body(1, 0), broken)).rejects.toThrow("bad json");
    expect(await owned()).toEqual([]);
  });

  it("409 locked_picture: picture 2 needs picture 1 complete", async () => {
    await givePoints(40);
    await setDay(14);
    await own(1, [0, 1, 2, 3, 4, 5, 6, 7]);
    expect(await buy(body(2, 0))).toEqual({ status: 409, body: { error: "locked_picture" } });
    expect(await owned()).toHaveLength(8);
  });

  it("409 locked_picture: picture 2 also needs day 8 (week 2 of the course)", async () => {
    await givePoints(40);
    await own(1, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    await setDay(7);
    expect(await buy(body(2, 0))).toEqual({ status: 409, body: { error: "locked_picture" } });
    await setDay(8);
    expect(ok(await buy(body(2, 0)))).toMatchObject({ status: "created", week: 2, piece: 0 });
  });

  it("the ninth piece completes the picture", async () => {
    await givePoints(40);
    await own(1, [0, 1, 2, 3, 4, 5, 6, 7]);
    expect(ok(await buy(body(1, 8)))).toEqual({
      status: "created", week: 1, piece: 8, pictureComplete: true, rewards: { balance: 4, lifetime: 40, level: 3 },
    });
    // and a duplicate of a complete picture says so too
    expect(ok(await buy(body(1, 2)))).toMatchObject({ status: "duplicate", pictureComplete: true });
  });

  it.each([
    ["no id", { week: 1, piece: 0 }],
    ["week 0", { id: randomUUID(), week: 0, piece: 0 }],
    ["week 54", { id: randomUUID(), week: 54, piece: 0 }],
    ["piece 9", { id: randomUUID(), week: 1, piece: 9 }],
    ["a price from the client", { id: randomUUID(), week: 1, piece: 0, cost: 0 }],
    ["not an object", [1, 0]],
  ])("400 invalid_body for %s, nothing written", async (_, b) => {
    await givePoints(4);
    expect(await buy(b)).toEqual({ status: 400, body: { error: "invalid_body" } });
    expect(await owned()).toEqual([]);
  });

  it("two buys at once on two connections with points for one: exactly one succeeds", async () => {
    await givePoints(4);
    const url = testDatabaseUrl();
    const c1 = postgres(url, { max: 1, onnotice: () => {} });
    const c2 = postgres(url, { max: 1, onnotice: () => {} });
    try {
      const [a, b] = await Promise.all([
        handleBuyPiece(body(1, 0), { db: drizzle(c1, { schema }), userId, now: NOW, pictures }),
        handleBuyPiece(body(1, 1), { db: drizzle(c2, { schema }), userId, now: NOW, pictures }),
      ]);
      const statuses = [a, b].map((r) => (r.status === 200 ? r.body.status : (r.body as { error: string }).error)).sort();
      expect(statuses).toEqual(["created", "insufficient_points"]);
      expect(await owned()).toHaveLength(1);
    } finally {
      await c1.end();
      await c2.end();
    }
  });

  it("the same id sent twice at once: one created, one duplicate, one charge", async () => {
    await givePoints(8);
    const b = body(1, 0);
    const results = (await Promise.all([buy(b), buy(b)])).map((r) => ok(r).status).sort();
    expect(results).toEqual(["created", "duplicate"]);
    expect(await owned()).toHaveLength(1);
  });

  it("the same id sent for another week answers for the stored week and charges nothing", async () => {
    await givePoints(8);
    const id = randomUUID();
    ok(await buy(body(1, 0, id)));
    expect(ok(await buy(body(2, 3, id)))).toMatchObject({ status: "duplicate", week: 1, piece: 0, rewards: { balance: 4 } });
    expect(await owned()).toHaveLength(1);
  });

  it("five buys at once of different pieces with points for two: exactly two succeed, the balance never goes below 0", async () => {
    await givePoints(8);
    const results = await Promise.all([0, 1, 2, 3, 4].map((p) => buy(body(1, p))));
    expect(results.filter((r) => r.status === 200)).toHaveLength(2);
    expect(results.filter((r) => r.status === 409).map((r) => r.body)).toEqual(Array(3).fill({ error: "insufficient_points" }));
    expect((await owned()).reduce((s, r) => s + r.cost, 0)).toBe(8);
  });
});
