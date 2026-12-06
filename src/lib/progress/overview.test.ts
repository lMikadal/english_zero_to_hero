import { describe, expect, it } from "vitest";
import { buildProgressOverview, topWeakPoints, type OverviewInput } from "./overview";
import type { WeakPoint } from "./drills";
import { attempt, card, DAY, NOW, review } from "./test-utils";
import type { VocabBankItem } from "./types";

const BANK: Record<string, VocabBankItem> = {
  "v-cat": { id: "v-cat", oxford: { list: "3000", level: "A1" } },
  "v-dog": { id: "v-dog", oxford: { list: "3000", level: "A1" } },
  "v-idea": { id: "v-idea", oxford: { list: "3000", level: "A2" } },
  "v-argue": { id: "v-argue", oxford: { list: "3000", level: "B1" } },
  "v-noodle": { id: "v-noodle", oxford: { list: "none", level: "A1" } },
};

const fresh: OverviewInput = {
  now: NOW,
  startDate: "2026-06-15",
  timeZone: "Asia/Bangkok",
  progress: [],
  cards: [],
  reviews: [],
  vocab: (id) => BANK[id] ?? null,
  checkpoints: [],
  streak: null,
  attempts: [],
};

/** Both directions of a word at stability 30 with a recalled latest review: "known" (docs/PROGRESS.md section 2). */
const knownWord = (vocabId: string) => ({
  cards: [card({ vocabId, direction: "en_th", stability: 30 }), card({ vocabId, direction: "th_en", stability: 30 })],
  reviews: [review({ vocabId, direction: "en_th" }), review({ vocabId, direction: "th_en" })],
});
const done = (day: number, completedAt: Date = NOW) => ({ day, status: "done" as const, score: 1, completedAt });

describe("buildProgressOverview", () => {
  it("a new learner: Pre-A1 towards A1 at 0%, no words, day 0 on track, no streak, no weak points", () => {
    expect(buildProgressOverview(fresh)).toEqual({
      cefr: { level: "preA1", next: { level: "A1", checkpointDay: 60, minKnownWords: 310 }, percentToNext: 0 },
      words: { known: 0, learned: 0, byLevel: [] },
      plan: { done: 0, total: 365, status: "on_track", daysBehind: 0, projectedFinish: null, courseComplete: false },
      streak: { current: 0, longest: 0 },
      weakPoints: [],
    });
  });

  it("counts known and learned words with the formula, split by Oxford level in A1, A2, B1 order", () => {
    const cat = knownWord("v-cat");
    const out = buildProgressOverview({
      ...fresh,
      cards: [
        ...cat.cards,
        card({ vocabId: "v-argue", stability: 1 }),
        card({ vocabId: "v-idea", stability: 1 }),
        card({ vocabId: "v-dog", stability: 1 }),
        card({ vocabId: "v-not-in-bank", stability: 1 }),
      ],
      reviews: cat.reviews,
    });
    expect(out.words).toEqual({
      known: 1,
      learned: 4,
      byLevel: [
        { level: "A1", known: 1, learned: 2 },
        { level: "A2", known: 0, learned: 1 },
        { level: "B1", known: 0, learned: 1 },
      ],
    });
  });

  it("lists the words outside the Oxford lists as one row after the CEFR levels", () => {
    const out = buildProgressOverview({ ...fresh, cards: [card({ vocabId: "v-noodle", stability: 1 }), card({ vocabId: "v-argue", stability: 1 })] });
    expect(out.words.byLevel).toEqual([
      { level: "B1", known: 0, learned: 1 },
      { level: "outside", known: 0, learned: 1 },
    ]);
  });

  it("a word whose latest review was a miss is learned but not known", () => {
    const cat = knownWord("v-cat");
    const out = buildProgressOverview({ ...fresh, cards: cat.cards, reviews: [...cat.reviews, review({ direction: "th_en", rating: 1, reviewedAt: new Date(NOW.getTime() + 1) })] });
    expect(out.words).toMatchObject({ known: 0, learned: 1 });
  });

  it("feeds the known words, done days and checkpoint results into estimateCefr", () => {
    const words = Array.from({ length: 310 }, (_, i) => `v-w${i}`);
    const bank = (id: string): VocabBankItem => ({ id, oxford: { list: "3000", level: "A1" } });
    const known = words.map(knownWord);
    const out = buildProgressOverview({
      ...fresh,
      vocab: bank,
      cards: known.flatMap((k) => k.cards),
      reviews: known.flatMap((k) => k.reviews),
      progress: Array.from({ length: 75 }, (_, i) => done(i + 1)),
      checkpoints: [{ afterDay: 60, score: 0.8 }],
    });
    // A1 reached; towards A2: words 310/710 = 43%, lessons 75/150 = 50% -> 43
    expect(out.cefr).toEqual({ level: "A1", next: { level: "A2", checkpointDay: 150, minKnownWords: 710 }, percentToNext: 43 });
  });

  it("at B1 there is no next level", () => {
    const words = Array.from({ length: 1630 }, (_, i) => `v-w${i}`);
    const known = words.map(knownWord);
    const out = buildProgressOverview({
      ...fresh,
      vocab: (id) => ({ id, oxford: { list: "3000", level: "B1" } }),
      cards: known.flatMap((k) => k.cards),
      reviews: known.flatMap((k) => k.reviews),
      checkpoints: [{ afterDay: 360, score: 0.9 }],
    });
    expect(out.cefr).toEqual({ level: "B1", next: null, percentToNext: null });
  });

  it("plan: behind with a projected finish date from estimatePace", () => {
    // started 20 days ago (expected day 21), 10 lessons done in the last 14 days -> 10 behind
    const out = buildProgressOverview({
      ...fresh,
      startDate: "2026-05-26",
      progress: Array.from({ length: 10 }, (_, i) => done(i + 1, new Date(NOW.getTime() - i * DAY))),
    });
    expect(out.plan).toEqual({ done: 10, total: 365, status: "behind", daysBehind: 10, projectedFinish: "2027-10-25", courseComplete: false });
  });

  it("plan: all 365 done is complete", () => {
    const out = buildProgressOverview({ ...fresh, startDate: "2025-06-01", progress: Array.from({ length: 365 }, (_, i) => done(i + 1)) });
    expect(out.plan).toMatchObject({ done: 365, courseComplete: true, status: "on_track" });
  });

  it("plan is null when the start date is not a date (the section is left out, nothing invented)", () => {
    expect(buildProgressOverview({ ...fresh, startDate: "not-a-date" }).plan).toBeNull();
  });

  it("streak: shows the stored run while alive (last active yesterday or today), 0 once lapsed; longest is kept", () => {
    expect(buildProgressOverview({ ...fresh, streak: { current: 4, longest: 9, lastActiveDate: "2026-06-14" } }).streak).toEqual({ current: 4, longest: 9 });
    expect(buildProgressOverview({ ...fresh, streak: { current: 4, longest: 9, lastActiveDate: "2026-06-13" } }).streak).toEqual({ current: 0, longest: 9 });
  });

  it("weak points come from weakPoints() (here: listening at 100% wrong over 5 lesson answers)", () => {
    const misses = Array.from({ length: 5 }, () => attempt({ skill: "listening", exerciseType: "dictation", correct: false }));
    const out = buildProgressOverview({ ...fresh, attempts: misses });
    expect(out.weakPoints.map((p) => [p.angle, p.key])).toEqual([
      ["exerciseType", "dictation"],
      ["skill", "listening"],
    ]);
  });
});

describe("topWeakPoints", () => {
  const p = (angle: WeakPoint["angle"], key: string, errorRate: number): WeakPoint => ({ angle, key, errorRate, attempts: 5, status: "not_started", passedOn: null });

  it("keeps the 5 worst across angles, worst first; ties by angle order then key", () => {
    const points = [
      p("phoneme", "phoneme:ae", 0.4),
      p("phoneme", "phoneme:th", 0.9),
      p("vocab", "vocab:v-cat", 0.5),
      p("exerciseType", "dictation", 0.5),
      p("skill", "listening", 0.35),
      p("skill", "speaking", 0.6),
      p("vocab", "vocab:v-a", 0.5),
    ];
    expect(topWeakPoints(points).map((x) => x.key)).toEqual(["phoneme:th", "speaking", "vocab:v-a", "vocab:v-cat", "dictation"]);
  });

  it("an empty list stays empty", () => expect(topWeakPoints([])).toEqual([]));
});

// Bonus word decks (docs/VOCABULARY.md 8): a learned bonus word is an ordinary carded word, so it counts as learned / known
// and in its Oxford level's row (B2 included); the estimated level still never goes above B1.
describe("bonus words in the overview", () => {
  it("known bonus words of every level (B2 too) are counted, but the estimate stays capped at B1", () => {
    const bank: Record<string, VocabBankItem> = {};
    const levels = ["A1", "A2", "B1", "B2"] as const;
    const ids = Array.from({ length: 3200 }, (_, i) => `v-w${i}`);
    ids.forEach((id, i) => (bank[id] = { id, oxford: { list: "3000", level: levels[i % 4] } }));
    const words = ids.map(knownWord);
    const all = [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360].map((afterDay) => ({ afterDay, score: 1 }));
    const out = buildProgressOverview({
      ...fresh,
      vocab: (id) => bank[id] ?? null,
      cards: words.flatMap((w) => w.cards),
      reviews: words.flatMap((w) => w.reviews),
      progress: Array.from({ length: 365 }, (_, i) => done(i + 1)),
      checkpoints: all,
    });
    expect(out.words.known).toBe(3200);
    expect(out.words.byLevel.map((l) => [l.level, l.known])).toEqual([["A1", 800], ["A2", 800], ["B1", 800], ["B2", 800]]);
    expect(out.cefr).toEqual({ level: "B1", next: null, percentToNext: null });
  });
});
