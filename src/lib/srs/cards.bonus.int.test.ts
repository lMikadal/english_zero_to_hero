// @vitest-environment node
// Bonus words join the ordinary review once they have cards (docs/VOCABULARY.md 8); without any, nothing changes.
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { progress, srsCards } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { handleCompleteReview } from "@/lib/server/review-complete-handler";
import { handlePostReviews } from "@/lib/server/review-handler";
import { REVIEW_SESSION, reviewItem, seedLocal } from "@/lib/server/test-helpers";
import { getReviewSummary, listExpectedWords, loadReviewQueue, reconcileCards, type CardContent } from "./cards";

const { sql, db } = connectTestDb();
const NOW = new Date("2026-11-25T10:00:00.000Z");
const BKK = "Asia/Bangkok";
let userId: string;

const vocab = new Set(["v-a", "v-b", "v-x", "v-y", "v-z"]);
const withBonus: CardContent = {
  getLesson: (d) => (d === 1 ? { vocab: ["v-a", "v-b"] } : null),
  getVocab: (id) => (vocab.has(id) ? { word: id, ipa: { us: `us-${id}`, uk: `uk-${id}` }, th: `th-${id}`, example: null } : null),
  bonusIds: () => ["v-x", "v-y", "v-z"],
};
const withoutBonus: CardContent = { getLesson: withBonus.getLesson, getVocab: withBonus.getVocab };

const past = new Date(NOW.getTime() - 3_600_000);
const addCard = (vocabId: string, direction: "en_th" | "th_en", due = past) => db.insert(srsCards).values({ userId, vocabId, direction, due, createdAt: past, updatedAt: past });
const cards = () => db.select().from(srsCards).where(eq(srsCards.userId, userId)).orderBy(srsCards.vocabId, srsCards.direction);

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 2, NOW);
  await db.insert(progress).values({ userId, day: 1, status: "done", startedAt: past, completedAt: past, score: 1 });
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("a learner who learned no bonus word sees exactly what they saw before", () => {
  it("same expected words, same queue, same summary with or without bonus decks in the content", async () => {
    await reconcileCards(db, userId, NOW, BKK, { content: withoutBonus });
    const a = await loadReviewQueue(db, userId, NOW, withoutBonus);
    const b = await loadReviewQueue(db, userId, NOW, withBonus);
    expect(b).toEqual(a);
    expect(await getReviewSummary(db, userId, NOW, withBonus)).toEqual(await getReviewSummary(db, userId, NOW, withoutBonus));
    expect((await listExpectedWords(db, userId, withBonus)).map((w) => w.vocabId)).toEqual(["v-a", "v-b"]);
    expect((await cards()).map((c) => c.vocabId)).toEqual(["v-a", "v-a", "v-b", "v-b"]); // no card was created for a bonus word
  });
});

describe("a learned bonus word (it has a card) is reviewed like a lesson word", () => {
  it("expected = lesson words in teaching order, then learned bonus words in deck order", async () => {
    await addCard("v-z", "en_th");
    await addCard("v-x", "en_th");
    await addCard("v-x", "th_en");
    expect((await listExpectedWords(db, userId, withBonus)).map((w) => [w.vocabId, w.day])).toEqual([["v-a", 1], ["v-b", 1], ["v-x", null], ["v-z", null]]);
  });

  it("reconcile adds a missing direction of a learned bonus word and never creates a card for an unlearned one", async () => {
    await addCard("v-y", "en_th");
    await reconcileCards(db, userId, NOW, BKK, { content: withBonus });
    expect((await cards()).map((c) => `${c.vocabId}|${c.direction}`)).toEqual(["v-a|en_th", "v-a|th_en", "v-b|en_th", "v-b|th_en", "v-y|en_th", "v-y|th_en"]);
  });

  it("its due cards are in the queue (after the lesson words' new cards) and counted on /practice", async () => {
    await addCard("v-x", "en_th");
    await addCard("v-x", "th_en", new Date(NOW.getTime() + 3 * 86_400_000));
    const queue = await loadReviewQueue(db, userId, NOW, withBonus);
    expect(queue.cards.map((c) => `${c.vocabId}|${c.direction}`)).toContain("v-x|en_th");
    expect(queue.cards.map((c) => `${c.vocabId}|${c.direction}`)).not.toContain("v-x|th_en");
    expect(queue.cards.find((c) => c.vocabId === "v-x")).toMatchObject({ word: "v-x", th: "th-v-x", ipa: "us-v-x" });
    expect(await getReviewSummary(db, userId, NOW, withBonus)).toEqual({ due: 2 + 1, withCard: 3 }); // a and b en_th (backfill: due now), x en_th
  });

  it("POST /api/reviews accepts its reviews; an unlearned bonus word is not_taught", async () => {
    await addCard("v-x", "en_th");
    await addCard("v-x", "th_en");
    const r = await handlePostReviews({ reviews: [reviewItem("v-x", "en_th", 3, NOW), reviewItem("v-y", "en_th", 3, NOW)] }, { db, userId, now: NOW, content: withBonus });
    expect(r.status).toBe(200);
    const results = (r.body as { results: { status: string; reason?: string }[] }).results;
    expect(results.map((x) => x.status)).toEqual(["created", "rejected"]);
    expect(results[1].reason).toBe("not_taught");
  });

  it("POST /api/reviews/complete counts its due cards: the day is not 'done' while one is left", async () => {
    await reconcileCards(db, userId, NOW, BKK, { content: withBonus });
    await addCard("v-x", "en_th");
    await addCard("v-x", "th_en", new Date(NOW.getTime() + 3 * 86_400_000));
    // review only the lesson words' due cards
    await handlePostReviews({ reviews: ["v-a", "v-b"].map((w) => reviewItem(w, "en_th", 4, NOW)) }, { db, userId, now: NOW, content: withBonus });
    const r = await handleCompleteReview({ sessionId: REVIEW_SESSION, startedAt: past.toISOString(), completedAt: NOW.toISOString() }, { db, userId, now: NOW, content: withBonus });
    expect(r.body).toMatchObject({ remainingDue: 1, countedForStreak: false });
  });
});
