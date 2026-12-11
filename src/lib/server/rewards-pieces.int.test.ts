// @vitest-environment node
// POST /api/rewards/pieces: open one piece of the CURRENT word picture with points, in one transaction that locks the profile
// row first (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์", docs/FEATURE_MAP.md).
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkIns, jigsawPieces, jigsawSolved, progress, user } from "@/db/schema";
import { cleanDatabase, connectTestDb, testDatabaseUrl } from "@/db/test-utils";
import { PIECE_COST } from "@/lib/rewards/config";
import type { PieceResponse } from "@/lib/rewards/contract";
import { handleBuyPiece, type PictureSource } from "./rewards-handler";
import { NOW, seedLocal, TEST_PICTURES } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const pictures = TEST_PICTURES;
const body = (picture: number, piece: number, id: string = randomUUID()) => ({ id, picture, piece });
const buy = (b: unknown, src: PictureSource = pictures, now = NOW) => handleBuyPiece(b, { db, userId, now, pictures: src });
const ok = (r: Awaited<ReturnType<typeof buy>>): PieceResponse => {
  if (r.status !== 200) throw new Error(`expected 200, got ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};
const owned = () => db.select().from(jigsawPieces).where(eq(jigsawPieces.userId, userId)).orderBy(jigsawPieces.picture, jigsawPieces.piece);

/** `n` points from check-ins on distinct past dates. */
const givePoints = async (n: number) => {
  if (n === 0) return;
  await db.insert(checkIns).values(
    Array.from({ length: n }, (_, i) => ({ userId, localDate: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), id: randomUUID(), checkedInAt: NOW, source: "backfill" as const })),
  );
};
/** Pieces owned without going through the handler (cost as stored at that time). */
const own = (picture: number, pieces: number[], cost = PIECE_COST) =>
  db.insert(jigsawPieces).values(pieces.map((piece) => ({ userId, picture, piece, id: randomUUID(), cost })));
/** Lesson `day` done (5 points, and it opens the pictures taught that day). */
const done = (day: number) => db.insert(progress).values({ userId, day, status: "done", startedAt: NOW, completedAt: NOW });
const solve = (picture: number, piecesOpen = 0) => db.insert(jigsawSolved).values({ userId, picture, id: randomUUID(), piecesOpen, solvedAt: NOW });

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
  await done(1); // pictures 1 and 2 are taught on day 1: picture 1 is current
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("POST /api/rewards/pieces", () => {
  it("buys a piece of the current picture: one row with the price frozen on it, the balance drops by the price", async () => {
    const b = body(1, 4);
    expect(await buy(b)).toEqual({
      status: 200,
      body: { status: "created", picture: 1, piece: 4, piecesOpen: [4], rewards: { balance: 1, lifetime: 5, level: 1 } },
    });
    const [row] = await owned();
    expect(row).toMatchObject({ id: b.id, picture: 1, piece: 4, cost: PIECE_COST });
  });

  it("piecesOpen lists every piece of that picture, in piece order", async () => {
    await givePoints(8);
    ok(await buy(body(1, 6)));
    expect(ok(await buy(body(1, 2))).piecesOpen).toEqual([2, 6]);
  });

  it("the balance uses the cost frozen on each earlier row, not today's price", async () => {
    await own(1, [0], 1); // bought when a piece cost 1
    expect(ok(await buy(body(1, 1)))).toMatchObject({ status: "created", rewards: { balance: 0, lifetime: 5 } });
    expect((await owned()).map((r) => r.cost)).toEqual([1, PIECE_COST]);
  });

  it("409 insufficient_points when the balance is below the price; nothing written", async () => {
    await own(1, [0], 2); // 3 points left
    expect(await buy(body(1, 1))).toEqual({ status: 409, body: { error: "insufficient_points" } });
    expect(await owned()).toHaveLength(1);
  });

  it("insufficient after spending: 9 points buy two pieces, the third is refused", async () => {
    await givePoints(4);
    ok(await buy(body(1, 0)));
    ok(await buy(body(1, 1)));
    expect(await buy(body(1, 2))).toEqual({ status: 409, body: { error: "insufficient_points" } });
    expect(await owned()).toHaveLength(2);
  });

  it("an owned piece bought again with a new id is 200 duplicate, no charge, even with no points left", async () => {
    await givePoints(3); // 8
    ok(await buy(body(1, 3)));
    ok(await buy(body(1, 4)));
    expect(await buy(body(1, 3))).toEqual({
      status: 200,
      body: { status: "duplicate", picture: 1, piece: 3, piecesOpen: [3, 4], rewards: { balance: 0, lifetime: 8, level: 1 } },
    });
    expect(await owned()).toHaveLength(2);
  });

  it("a resend with the same id is duplicate with no second charge, even after the picture was solved or its file has gone", async () => {
    await givePoints(3);
    const b = body(1, 3);
    ok(await buy(b));
    expect(ok(await buy(b))).toEqual({ status: "duplicate", picture: 1, piece: 3, piecesOpen: [3], rewards: { balance: 4, lifetime: 8, level: 1 } });
    await solve(1, 1);
    expect(ok(await buy(b))).toMatchObject({ status: "duplicate", picture: 1, piece: 3 });
    expect(ok(await buy(b, { list: () => [] }))).toMatchObject({ status: "duplicate", picture: 1, piece: 3 });
    expect(await owned()).toHaveLength(1);
  });

  it("the same id sent for another piece or picture answers for the piece it was stored for (the request was already handled)", async () => {
    await givePoints(3);
    const b = body(1, 3);
    ok(await buy(b));
    expect(ok(await buy(body(1, 5, b.id)))).toMatchObject({ status: "duplicate", picture: 1, piece: 3, rewards: { balance: 4 } });
    expect(ok(await buy(body(2, 0, b.id)))).toMatchObject({ status: "duplicate", picture: 1, piece: 3, rewards: { balance: 4 } });
    expect((await owned()).map((r) => r.piece)).toEqual([3]);
  });

  it("an id that belongs to another learner's piece is 409 id_conflict, not a 500, and charges nothing", async () => {
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    const id = randomUUID();
    await db.insert(jigsawPieces).values({ userId: "other", picture: 1, piece: 0, id, cost: PIECE_COST });
    expect(await buy(body(1, 0, id))).toEqual({ status: 409, body: { error: "id_conflict" } });
    expect(await owned()).toEqual([]);
  });

  it("409 no_picture when the collection has no picture with that number, before anything else (even with points)", async () => {
    await givePoints(40);
    expect(await buy(body(4, 0))).toEqual({ status: 409, body: { error: "no_picture" } });
    expect(await buy(body(1, 0), { list: () => [] })).toEqual({ status: 409, body: { error: "no_picture" } });
    expect(await owned()).toEqual([]);
  });

  it("a picture collection that cannot be read is an error (a 500 the queue retries), never no_picture: the purchase must not be dropped", async () => {
    const broken: PictureSource = { list: () => { throw new Error("bad json"); } };
    await expect(buy(body(1, 0), broken)).rejects.toThrow("bad json");
    expect(await owned()).toEqual([]);
  });

  it("409 not_current_picture: a later picture, even one whose lesson is done", async () => {
    await givePoints(40);
    expect(await buy(body(2, 0))).toEqual({ status: 409, body: { error: "not_current_picture" } });
    expect(await owned()).toEqual([]);
  });

  it("409 not_current_picture: a solved picture (its pieces cannot be bought any more); the next one can", async () => {
    await givePoints(40);
    await solve(1);
    expect(await buy(body(1, 0))).toEqual({ status: 409, body: { error: "not_current_picture" } });
    expect(ok(await buy(body(2, 0)))).toMatchObject({ status: "created", picture: 2, piece: 0 });
  });

  it("409 not_current_picture when there is no current picture: the next lesson is not done, or everything is solved", async () => {
    await givePoints(40);
    await solve(1);
    await solve(2);
    expect(await buy(body(3, 0))).toEqual({ status: 409, body: { error: "not_current_picture" } });
    await done(3);
    expect(ok(await buy(body(3, 0)))).toMatchObject({ status: "created", picture: 3 });
    await solve(3, 1);
    expect(await buy(body(3, 1))).toEqual({ status: 409, body: { error: "not_current_picture" } });
  });

  it("all nine pieces can be bought; the picture is still not solved (a guess solves it)", async () => {
    await givePoints(40);
    await own(1, [0, 1, 2, 3, 4, 5, 6, 7]);
    expect(ok(await buy(body(1, 8)))).toEqual({
      status: "created", picture: 1, piece: 8, piecesOpen: [0, 1, 2, 3, 4, 5, 6, 7, 8], rewards: { balance: 9, lifetime: 45, level: 3 },
    });
    expect(await db.select().from(jigsawSolved)).toEqual([]);
  });

  it.each([
    ["no id", { picture: 1, piece: 0 }],
    ["picture 0", { id: randomUUID(), picture: 0, piece: 0 }],
    ["picture 1000", { id: randomUUID(), picture: 1000, piece: 0 }],
    ["piece 9", { id: randomUUID(), picture: 1, piece: 9 }],
    ["a price from the client", { id: randomUUID(), picture: 1, piece: 0, cost: 0 }],
    ["the old body with week", { id: randomUUID(), week: 1, piece: 0 }],
    ["not an object", [1, 0]],
  ])("400 invalid_body for %s, nothing written", async (_, b) => {
    expect(await buy(b)).toEqual({ status: 400, body: { error: "invalid_body" } });
    expect(await owned()).toEqual([]);
  });

  it("two buys at once on two connections with points for one: exactly one succeeds", async () => {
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
    await givePoints(3);
    const b = body(1, 0);
    const results = (await Promise.all([buy(b), buy(b)])).map((r) => ok(r).status).sort();
    expect(results).toEqual(["created", "duplicate"]);
    expect(await owned()).toHaveLength(1);
  });

  it("five buys at once of different pieces with points for two: exactly two succeed, the balance never goes below 0", async () => {
    await givePoints(3); // 8
    const results = await Promise.all([0, 1, 2, 3, 4].map((p) => buy(body(1, p))));
    expect(results.filter((r) => r.status === 200)).toHaveLength(2);
    expect(results.filter((r) => r.status === 409).map((r) => r.body)).toEqual(Array(3).fill({ error: "insufficient_points" }));
    expect((await owned()).reduce((s, r) => s + r.cost, 0)).toBe(8);
  });
});
