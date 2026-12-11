// @vitest-environment node
// POST /api/rewards/guess: guess the word of the CURRENT picture. A right guess solves it (one jigsaw_solved row, written in
// the same transaction and under the same profile lock as buying a piece) and the next picture becomes current. Wrong guesses
// are not stored (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์", docs/FEATURE_MAP.md).
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkIns, jigsawPieces, jigsawSolved, progress, user } from "@/db/schema";
import { cleanDatabase, connectTestDb, testDatabaseUrl } from "@/db/test-utils";
import { PIECE_COST } from "@/lib/rewards/config";
import type { GuessResponse } from "@/lib/rewards/contract";
import { handleBuyPiece, handleGuess, type PictureSource } from "./rewards-handler";
import { NOW, seedLocal, TEST_PICTURES } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const pictures = TEST_PICTURES;
const body = (picture: number, guess: string, id: string = randomUUID()) => ({ id, picture, guess });
const guess = (b: unknown, src: PictureSource = pictures, now = NOW) => handleGuess(b, { db, userId, now, pictures: src });
const ok = (r: Awaited<ReturnType<typeof guess>>): GuessResponse => {
  if (r.status !== 200) throw new Error(`expected 200, got ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};
const solvedRows = () => db.select().from(jigsawSolved).where(eq(jigsawSolved.userId, userId)).orderBy(jigsawSolved.picture);
const done = (day: number) => db.insert(progress).values({ userId, day, status: "done", startedAt: NOW, completedAt: NOW });
const own = (picture: number, pieces: number[]) =>
  db.insert(jigsawPieces).values(pieces.map((piece) => ({ userId, picture, piece, id: randomUUID(), cost: PIECE_COST })));
const givePoints = async (n: number) => {
  await db.insert(checkIns).values(
    Array.from({ length: n }, (_, i) => ({ userId, localDate: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), id: randomUUID(), checkedInAt: NOW, source: "backfill" as const })),
  );
};
/** Two separate connections, as two requests of the app would use. */
async function twoConnections<T>(run: (a: typeof db, b: typeof db) => Promise<T>): Promise<T> {
  const url = testDatabaseUrl();
  const c1 = postgres(url, { max: 1, onnotice: () => {} });
  const c2 = postgres(url, { max: 1, onnotice: () => {} });
  try {
    return await run(drizzle(c1, { schema }) as unknown as typeof db, drizzle(c2, { schema }) as unknown as typeof db);
  } finally {
    await c1.end();
    await c2.end();
  }
}

/** Holds this learner's profile row lock (FOR UPDATE) in its own transaction until release(). */
async function holdProfileLock(): Promise<{ release: () => Promise<void> }> {
  const c = postgres(testDatabaseUrl(), { max: 1, onnotice: () => {} });
  let release: () => void = () => {};
  const released = new Promise<void>((r) => (release = r));
  let locked: () => void = () => {};
  const isLocked = new Promise<void>((r) => (locked = r));
  const tx = c.begin(async (t) => {
    await t`SELECT 1 FROM profiles WHERE user_id = ${userId} FOR UPDATE`;
    locked();
    await released;
  });
  await isLocked;
  let ended: Promise<void> | null = null;
  return { release: () => (ended ??= (async () => { release(); await tx; await c.end(); })()) };
}

/** Waits (up to 3 s) until at least `n` sessions of the test database wait on a lock. */
async function waitForLockWaiters(n: number): Promise<void> {
  for (let i = 0; i < 300; i++) {
    const [r] = await sql`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if ((r.n as number) >= n) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`expected ${n} request(s) waiting on the profile lock; none waits (is the lock taken?)`);
}

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
  await done(1); // pictures 1 (cat) and 2 (dog) are taught on day 1: picture 1 is current
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("POST /api/rewards/guess", () => {
  it("a wrong guess: correct false, nothing stored, and it can be tried again", async () => {
    expect(await guess(body(1, "dog"))).toEqual({ status: 200, body: { correct: false } });
    expect(await guess(body(1, "cats"))).toEqual({ status: 200, body: { correct: false } });
    expect(await solvedRows()).toEqual([]);
  });

  it("a right guess solves the picture: the word, its meaning, the next picture, the totals; one row with the pieces open then", async () => {
    await givePoints(3); // 8 points
    await own(1, [4, 0]);
    const b = body(1, "  CAT. ");
    expect(await guess(b)).toEqual({
      status: 200,
      body: { correct: true, picture: 1, word: "cat", meaningTh: "แมว", nextPicture: 2, rewards: { balance: 0, lifetime: 8, level: 1 } },
    });
    const [row] = await solvedRows();
    expect(row).toMatchObject({ id: b.id, picture: 1, piecesOpen: 2 });
    expect(row.solvedAt.toISOString()).toBe(NOW.toISOString());
  });

  it("can guess with no piece open (0 pieces, 0 points spent)", async () => {
    expect(ok(await guess(body(1, "cat")))).toMatchObject({ correct: true, nextPicture: 2 });
    expect((await solvedRows())[0].piecesOpen).toBe(0);
  });

  it("an accepted spelling is right too", async () => {
    ok(await guess(body(1, "cat")));
    expect(ok(await guess(body(2, "Dogs")))).toMatchObject({ correct: true, picture: 2, word: "dog" });
  });

  it("nextPicture is null when the next one waits for a lesson, and when all are solved", async () => {
    ok(await guess(body(1, "cat")));
    expect(ok(await guess(body(2, "dog")))).toMatchObject({ correct: true, nextPicture: null });
    expect(await guess(body(3, "fish"))).toEqual({ status: 409, body: { error: "not_current_picture" } });
    await done(3);
    expect(ok(await guess(body(3, "fish")))).toMatchObject({ correct: true, nextPicture: null });
    expect((await solvedRows()).map((r) => r.picture)).toEqual([1, 2, 3]);
  });

  it("the same id again answers the same right guess, writes nothing, whatever the new body says", async () => {
    const b = body(1, "cat");
    const first = ok(await guess(b));
    expect(ok(await guess(b))).toEqual(first);
    expect(ok(await guess(body(2, "zebra", b.id)))).toEqual(first);
    expect(await solvedRows()).toHaveLength(1);
  });

  it("409 already_solved for a solved picture with a new id (right or wrong guess)", async () => {
    ok(await guess(body(1, "cat")));
    expect(await guess(body(1, "cat"))).toEqual({ status: 409, body: { error: "already_solved" } });
    expect(await guess(body(1, "dog"))).toEqual({ status: 409, body: { error: "already_solved" } });
    expect(await solvedRows()).toHaveLength(1);
  });

  it("409 not_current_picture for a later picture, even with the right word", async () => {
    expect(await guess(body(2, "dog"))).toEqual({ status: 409, body: { error: "not_current_picture" } });
    expect(await solvedRows()).toEqual([]);
  });

  it("409 not_current_picture before day 1 is done (no picture yet)", async () => {
    await db.delete(progress).where(eq(progress.userId, userId));
    expect(await guess(body(1, "cat"))).toEqual({ status: 409, body: { error: "not_current_picture" } });
  });

  it("409 no_picture for a number with no picture", async () => {
    expect(await guess(body(4, "cat"))).toEqual({ status: 409, body: { error: "no_picture" } });
    expect(await guess(body(1, "cat"), { list: () => [] })).toEqual({ status: 409, body: { error: "no_picture" } });
  });

  it("an id that belongs to another learner's solved row is 409 id_conflict, nothing written", async () => {
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    const id = randomUUID();
    await db.insert(jigsawSolved).values({ userId: "other", picture: 1, id, piecesOpen: 0, solvedAt: NOW });
    expect(await guess(body(1, "cat", id))).toEqual({ status: 409, body: { error: "id_conflict" } });
    expect(await solvedRows()).toEqual([]);
  });

  it("a collection that cannot be read is an error (500), not an answer", async () => {
    await expect(guess(body(1, "cat"), { list: () => { throw new Error("bad json"); } })).rejects.toThrow("bad json");
  });

  it.each([
    ["no id", { picture: 1, guess: "cat" }],
    ["an empty guess", { id: randomUUID(), picture: 1, guess: "  " }],
    ["a guess over 40 characters", { id: randomUUID(), picture: 1, guess: "c".repeat(41) }],
    ["picture 0", { id: randomUUID(), picture: 0, guess: "cat" }],
    ["a correct flag from the client", { id: randomUUID(), picture: 1, guess: "cat", correct: true }],
  ])("400 invalid_body for %s, nothing written", async (_, b) => {
    expect(await guess(b)).toEqual({ status: 400, body: { error: "invalid_body" } });
    expect(await solvedRows()).toEqual([]);
  });

  describe("at the same moment, on two connections (the profile lock orders them)", () => {
    // Deterministic: a separate transaction holds the profile row lock; the first request is started and seen waiting on it,
    // then the second; Postgres grants a row lock to waiters in arrival order, so releasing it runs them in that order. With
    // the handlers' lock removed nothing waits, and waitForLockWaiters fails.
    for (const first of ["guess", "buy"] as const) {
      it(`a right guess and a piece purchase, ${first} queued first: both wait for the lock, then run in that order`, async () => {
        await givePoints(4); // 9 points: one piece owned (4), enough for one more
        await own(1, [0]);
        const lock = await holdProfileLock();
        const finished = { guess: false, buy: false };
        const url = testDatabaseUrl();
        const c1 = postgres(url, { max: 1, onnotice: () => {} });
        const c2 = postgres(url, { max: 1, onnotice: () => {} });
        try {
          const startGuess = () => handleGuess(body(1, "cat"), { db: drizzle(c1, { schema }) as unknown as typeof db, userId, now: NOW, pictures }).then((r) => ((finished.guess = true), r));
          const startBuy = () => handleBuyPiece({ id: randomUUID(), picture: 1, piece: 5 }, { db: drizzle(c2, { schema }) as unknown as typeof db, userId, now: NOW, pictures }).then((r) => ((finished.buy = true), r));
          const g = first === "guess" ? startGuess() : startBuy();
          await waitForLockWaiters(1);
          const h = first === "guess" ? startBuy() : startGuess();
          await waitForLockWaiters(2);
          expect(finished).toEqual({ guess: false, buy: false });
          await lock.release();
          const [guessed, bought] = first === "guess" ? [await g, await h] : [await h, await g];

          expect(ok(guessed as Awaited<ReturnType<typeof guess>>)).toMatchObject({ correct: true, nextPicture: 2 });
          const pieces = await db.select().from(jigsawPieces).where(eq(jigsawPieces.picture, 1));
          const [row] = await solvedRows();
          if (first === "guess") {
            expect(bought).toEqual({ status: 409, body: { error: "not_current_picture" } });
            expect([row.piecesOpen, pieces.length]).toEqual([1, 1]);
          } else {
            expect(bought).toMatchObject({ status: 200, body: { status: "created", picture: 1, piece: 5 } });
            expect([row.piecesOpen, pieces.length]).toEqual([2, 2]);
          }
        } finally {
          await lock.release();
          await c1.end();
          await c2.end();
        }
      });
    }

    it("the same guess id twice: both answer correct with the same body, one row", async () => {
      const b = body(1, "cat");
      const [x, y] = await twoConnections((a, c) =>
        Promise.all([handleGuess(b, { db: a, userId, now: NOW, pictures }), handleGuess(b, { db: c, userId, now: NOW, pictures })]),
      );
      expect(x).toEqual(y);
      expect(ok(x)).toMatchObject({ correct: true, nextPicture: 2 });
      expect(await solvedRows()).toHaveLength(1);
    });

    it("two right guesses with different ids: one solves, the other is already_solved (never a 500 or id_conflict)", async () => {
      const [x, y] = await twoConnections((a, c) =>
        Promise.all([handleGuess(body(1, "cat"), { db: a, userId, now: NOW, pictures }), handleGuess(body(1, "CAT"), { db: c, userId, now: NOW, pictures })]),
      );
      const outcomes = [x, y].map((r) => (r.status === 200 ? "correct" : (r.body as { error: string }).error)).sort();
      expect(outcomes).toEqual(["already_solved", "correct"]);
      expect(await solvedRows()).toHaveLength(1);
    });
  });
});
