// @vitest-environment node
// What /practice and /bonus read: the decks with learned / total and the lock, and the next batch (docs/VOCABULARY.md 8).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { progress, srsCards } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { seedLocal } from "@/lib/server/test-helpers";
import type { BonusDeck } from "./decks";
import { getBonusOverview, repoBonus } from "./server";

const { sql, db } = connectTestDb();
const NOW = new Date("2026-11-25T10:00:00.000Z");
let userId: string;
const DECKS: BonusDeck[] = [
  { level: "A1", ids: ["v-afraid", "v-become", "v-bicycle"] },
  { level: "A2", ids: ["v-against"] },
  { level: "B1", ids: ["v-border"] },
  { level: "B2", ids: ["v-abandon"] },
];
const source = { decks: () => DECKS };
const finishDays = (n: number) =>
  db.insert(progress).values(Array.from({ length: n }, (_, i) => ({ userId, day: i + 1, status: "done" as const, startedAt: NOW, completedAt: NOW, score: 1 })));

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1, NOW);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("getBonusOverview", () => {
  it("a new learner: every deck locked with its day, no batch", async () => {
    const o = await getBonusOverview(db, userId, source);
    expect(o.decks.map((d) => [d.level, d.unlocked, d.unlockAfterDay, d.learned, d.total])).toEqual([
      ["A1", false, 60, 0, 3], ["A2", false, 150, 0, 1], ["B1", false, 270, 0, 1], ["B2", false, 365, 0, 1],
    ]);
    expect(o.next).toBeNull();
  });

  it("after day 60 with one word learned (a card in either review direction): A1 open, 1 / 3, the next two words", async () => {
    await finishDays(60);
    await db.insert(srsCards).values([{ userId, vocabId: "v-become", direction: "th_en" }, { userId, vocabId: "v-hello", direction: "en_th" }]);
    const o = await getBonusOverview(db, userId, source);
    expect(o.decks[0]).toEqual({ level: "A1", total: 3, learned: 1, unlocked: true, unlockAfterDay: 60 });
    expect(o.next).toEqual({ level: "A1", ids: ["v-afraid", "v-bicycle"] });
  });

  it("the real content: four decks read from content/vocab/oxford-3000-bonus in file order", () => {
    const decks = repoBonus.decks();
    expect(decks.map((d) => d.level)).toEqual(["A1", "A2", "B1", "B2"]);
    expect(decks[0].ids.slice(0, 3)).toEqual(["v-afraid", "v-become", "v-bicycle"]);
  });
});
