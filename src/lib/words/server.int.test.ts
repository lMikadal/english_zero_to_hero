// @vitest-environment node
// What /words and /words/[id] read: each word's status from the learner's cards and reviews, the Oxford 3000 count,
// and one word's details (docs/VOCABULARY.md 5).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { srsCards, srsReviews } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { getVocabEntry } from "@/lib/content/repo";
import type { VocabItem } from "@/lib/content/schema";
import { seedLocal } from "@/lib/server/test-helpers";
import { getWordBank, getWordDetail, repoWordSource, type WordSource } from "./server";

const { sql, db } = connectTestDb();
const NOW = new Date("2026-12-06T05:00:00.000Z"); // 12:00 in Bangkok
let userId: string;

const IDS = ["v-hello", "v-ring", "v-ring-noun", "v-wake-up", "v-afraid"];
const WORDS: VocabItem[] = IDS.map((id) => {
  const v = getVocabEntry(id);
  if (!v) throw new Error(`fixture word ${id} is missing from content/vocab`);
  return v;
});
const source: WordSource = {
  words: () => WORDS,
  sharedPos: (v) => (WORDS.filter((w) => w.word === v.word).length > 1 ? v.pos : null),
  bonusDecks: () => [{ level: "A1", ids: ["v-afraid"] }],
  teachingDay: (id) => ({ "v-hello": 1, "v-ring": 120, "v-ring-noun": 118, "v-wake-up": 12 })[id] ?? null,
};

const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
/** A card that counts as "known" (stability >= 21 in both directions) once both directions' last review is recalled. */
const stable = (vocabId: string, direction: "en_th" | "th_en", due: Date) => ({ userId, vocabId, direction, due, stability: 30, state: 2 as const });

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1, NOW);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("getWordBank", () => {
  it("a new learner: every word not started, sorted by word, pos only for a shared headword, the Oxford 3000 count", async () => {
    const bank = await getWordBank(db, userId, source);
    expect(bank.entries.map((e) => [e.id, e.pos, e.status])).toEqual([
      ["v-afraid", null, "not_started"],
      ["v-hello", null, "not_started"],
      ["v-ring", "verb", "not_started"],
      ["v-ring-noun", "noun", "not_started"],
      ["v-wake-up", null, "not_started"],
    ]);
    expect(bank.entries[1]).toEqual({ id: "v-hello", word: "hello", pos: null, th: WORDS[0].th, list: "3000", level: "A1", topics: ["greetings"], status: "not_started" });
    expect(bank.summary).toEqual({ met: 0, total: 4, byLevel: [{ level: "A1", met: 0, total: 2 }, { level: "A2", met: 0, total: 2 }] });
    expect(bank.levels).toEqual(["A1", "A2", "outside"]);
  });

  it("status: a card = กำลังเรียน; known (both directions stable and last recalled) = จำได้แล้ว; cards of other words are ignored", async () => {
    await db.insert(srsCards).values([
      { userId, vocabId: "v-ring", direction: "en_th" },
      stable("v-hello", "en_th", day(20)),
      stable("v-hello", "th_en", day(25)),
      { userId, vocabId: "v-not-in-bank", direction: "en_th" },
    ]);
    const review = (direction: "en_th" | "th_en") => ({
      userId, vocabId: "v-hello", direction, rating: 3, reviewedAt: day(-1), stateAfter: {}, stateBefore: { state: 2 },
    });
    await db.insert(srsReviews).values([review("en_th"), review("th_en")]);
    const bank = await getWordBank(db, userId, source);
    const status = Object.fromEntries(bank.entries.map((e) => [e.id, e.status]));
    expect(status).toEqual({ "v-afraid": "not_started", "v-hello": "known", "v-ring": "learning", "v-ring-noun": "not_started", "v-wake-up": "not_started" });
    expect(bank.summary.met).toBe(2);
    expect(bank.summary.byLevel).toEqual([{ level: "A1", met: 1, total: 2 }, { level: "A2", met: 1, total: 2 }]);
  });

  it("only the latest review of each direction decides: an old miss does not matter, a latest miss does", async () => {
    await db.insert(srsCards).values([
      stable("v-hello", "en_th", day(20)), stable("v-hello", "th_en", day(25)),
      stable("v-afraid", "en_th", day(20)), stable("v-afraid", "th_en", day(25)),
    ]);
    const review = (vocabId: string, direction: "en_th" | "th_en", rating: number, at: Date) => ({
      userId, vocabId, direction, rating, reviewedAt: at, stateAfter: {}, stateBefore: { state: 2 },
    });
    await db.insert(srsReviews).values([
      review("v-hello", "en_th", 1, day(-9)), review("v-hello", "en_th", 3, day(-1)), review("v-hello", "th_en", 3, day(-1)),
      review("v-afraid", "en_th", 3, day(-9)), review("v-afraid", "en_th", 1, day(-1)), review("v-afraid", "th_en", 3, day(-1)),
    ]);
    const bank = await getWordBank(db, userId, source);
    const status = Object.fromEntries(bank.entries.map((e) => [e.id, e.status]));
    expect(status["v-hello"]).toBe("known");
    expect(status["v-afraid"]).toBe("learning");
    expect((await getWordDetail(db, userId, "v-hello", NOW, source))?.status).toBe("known");
    expect((await getWordDetail(db, userId, "v-afraid", NOW, source))?.status).toBe("learning");
  });

  it("the real content: every entry of the bank, Oxford 3000 total = course + bonus words of the list", async () => {
    const bank = await getWordBank(db, userId, repoWordSource());
    expect(bank.entries.length).toBeGreaterThan(2000);
    expect(bank.summary.total).toBe(bank.entries.filter((e) => e.list === "3000").length);
    expect(bank.entries.some((e) => e.id === "v-afraid")).toBe(true);
  });
});

describe("getWordDetail", () => {
  it("an unknown id is null", async () => {
    expect(await getWordDetail(db, userId, "v-nothing", NOW, source)).toBeNull();
  });

  it("a course word with no card: the entry, its teaching day, not started, no next review", async () => {
    const d = await getWordDetail(db, userId, "v-ring", NOW, source);
    expect(d).toMatchObject({ id: "v-ring", word: "ring", pos: "verb", status: "not_started", nextReview: null, origin: { kind: "course", day: 120 } });
    expect(d?.examples.length).toBeGreaterThan(0);
    expect(d?.ipa.us.length).toBeGreaterThan(0);
  });

  it("a bonus word with cards: its deck, learning, the earliest due date in the learner's zone", async () => {
    await db.insert(srsCards).values([
      { userId, vocabId: "v-afraid", direction: "en_th", due: new Date("2026-12-07T17:00:00Z") },
      { userId, vocabId: "v-afraid", direction: "th_en", due: new Date("2026-12-08T17:00:00Z") },
    ]);
    const d = await getWordDetail(db, userId, "v-afraid", NOW, source);
    expect(d).toMatchObject({
      id: "v-afraid", status: "learning", nextReview: { date: "2026-12-08", dueNow: false }, origin: { kind: "bonus", level: "A1" },
      collocations: ["be afraid of", "feel afraid"], forms: { comparative: "more afraid", superlative: "most afraid" },
    });
  });
});
