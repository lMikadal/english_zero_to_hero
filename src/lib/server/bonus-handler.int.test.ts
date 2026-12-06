// @vitest-environment node
// POST /api/bonus/learn: learning a batch of bonus words creates their review cards (docs/VOCABULARY.md 8, docs/FEATURE_MAP.md).
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { profiles, progress, srsCards } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { BonusDeck } from "@/lib/bonus/decks";
import type { LearnBonusResponse } from "@/lib/bonus/contract";
import { initialDues } from "@/lib/srs/initial";
import { handleLearnBonus } from "./bonus-handler";
import { seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
const NOW = new Date("2026-11-25T10:00:00.000Z"); // 17:00 in Bangkok
const BKK = "Asia/Bangkok";
let userId: string;

const DECKS: BonusDeck[] = [
  { level: "A1", ids: ["v-afraid", "v-become", "v-bicycle"] },
  { level: "A2", ids: ["v-against", "v-among"] },
  { level: "B1", ids: [] },
  { level: "B2", ids: ["v-abandon"] },
];
const bonus = { decks: () => DECKS };
const finishDays = async (n: number) => {
  const completedAt = new Date(NOW.getTime() - 86_400_000);
  await db.insert(progress).values(Array.from({ length: n }, (_, i) => ({ userId, day: i + 1, status: "done" as const, startedAt: completedAt, completedAt, score: 1 })));
};
const body = (over: Record<string, unknown> = {}) => ({ id: randomUUID(), level: "A1", vocabIds: ["v-afraid", "v-become"], learnedAt: new Date(NOW.getTime() - 60_000).toISOString(), ...over });
const learn = (b: unknown, now = NOW) => handleLearnBonus(b, { db, userId, now, bonus });
const cards = () => db.select().from(srsCards).where(eq(srsCards.userId, userId)).orderBy(srsCards.vocabId, srsCards.direction);

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 61, NOW);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("POST /api/bonus/learn", () => {
  it("creates both review cards of every word, due like a lesson finished at learnedAt (en_th tomorrow, th_en the day after)", async () => {
    await finishDays(60);
    const b = body();
    const r = await learn(b);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ level: "A1", created: 4, learned: 2, total: 3 } satisfies LearnBonusResponse);
    const dues = initialDues({ kind: "lesson", completedAt: new Date(b.learnedAt) }, NOW, BKK);
    expect((await cards()).map((c) => [c.vocabId, c.direction, c.state, c.due.toISOString()])).toEqual([
      ["v-afraid", "en_th", 0, dues.en_th.toISOString()],
      ["v-afraid", "th_en", 0, dues.th_en.toISOString()],
      ["v-become", "en_th", 0, dues.en_th.toISOString()],
      ["v-become", "th_en", 0, dues.th_en.toISOString()],
    ]);
    expect(dues.en_th.toISOString()).toBe("2026-11-25T17:00:00.000Z"); // 00:00 on 26 Nov in Bangkok: not due today
  });

  it("idempotent: the same request again (or the same words in a new request) changes nothing", async () => {
    await finishDays(60);
    const b = body();
    await learn(b);
    const before = await cards();
    const again = await learn(b, new Date(NOW.getTime() + 3_600_000));
    expect(again).toEqual({ status: 200, body: { level: "A1", created: 0, learned: 2, total: 3 } });
    expect(await learn(body({ vocabIds: ["v-become"] }))).toMatchObject({ status: 200, body: { created: 0, learned: 2 } });
    expect(await cards()).toEqual(before);
  });

  it("a locked deck is refused with 409 locked_deck and nothing is written", async () => {
    await finishDays(59);
    expect(await learn(body())).toEqual({ status: 409, body: { error: "locked_deck" } });
    await db.insert(progress).values({ userId, day: 60, status: "done", startedAt: NOW, completedAt: NOW, score: 1 });
    expect(await learn(body({ level: "A2", vocabIds: ["v-among"] }))).toEqual({ status: 409, body: { error: "locked_deck" } });
    expect(await cards()).toEqual([]);
  });

  it("the B2 deck opens after day 365 even if no other deck was started", async () => {
    await finishDays(365);
    await db.update(profiles).set({ currentDay: 365 }).where(eq(profiles.userId, userId));
    expect(await learn(body({ level: "B2", vocabIds: ["v-abandon"] }))).toMatchObject({ status: 200, body: { level: "B2", created: 2, learned: 1, total: 1 } });
  });

  it("a word that is not in that deck (another deck, a lesson word, an unknown id) refuses the whole request with 400 unknown_word", async () => {
    await finishDays(150);
    for (const ids of [["v-afraid", "v-among"], ["v-hello"], ["v-nope"]]) {
      expect(await learn(body({ vocabIds: ids }))).toEqual({ status: 400, body: { error: "unknown_word" } });
    }
    expect(await cards()).toEqual([]);
  });

  it("a request mixing a valid word and an unknown id writes nothing (not even the valid word's cards)", async () => {
    await finishDays(60);
    expect(await learn(body({ vocabIds: ["v-afraid", "v-not-a-word"] }))).toEqual({ status: 400, body: { error: "unknown_word" } });
    expect(await cards()).toEqual([]);
  });

  it("a duplicate request creates no second card: still exactly two rows per word", async () => {
    await finishDays(60);
    const b = body({ vocabIds: ["v-bicycle"] });
    await learn(b);
    await learn(b);
    await learn({ ...b, id: randomUUID() });
    expect((await cards()).map((c) => `${c.vocabId}|${c.direction}`)).toEqual(["v-bicycle|en_th", "v-bicycle|th_en"]);
  });

  it("an invalid body is 400 invalid_body (more than the batch size, duplicates, a bad level)", async () => {
    await finishDays(60);
    const eleven = Array.from({ length: 11 }, (_, i) => `v-w${i}`);
    for (const b of [{}, body({ vocabIds: [] }), body({ vocabIds: eleven }), body({ vocabIds: ["v-afraid", "v-afraid"] }), body({ level: "C1" }), body({ id: "x" })]) {
      expect(await learn(b)).toEqual({ status: 400, body: { error: "invalid_body" } });
    }
  });

  it("learnedAt is clamped to the server's clock: a future time cannot push the first review later", async () => {
    await finishDays(60);
    await learn(body({ learnedAt: "2027-01-01T00:00:00.000Z" }));
    const [first] = await cards();
    expect(first.due.toISOString()).toBe("2026-11-25T17:00:00.000Z");
  });
});
