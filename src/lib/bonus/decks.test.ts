import { describe, expect, it } from "vitest";
import { BONUS_BATCH_SIZE, BONUS_UNLOCK_AFTER_DAY, bonusFileLevel } from "./config";
import { deckStatuses, isDeckUnlocked, nextBatch, type BonusDeck } from "./decks";

const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `v-${prefix}${i + 1}`);
const DECKS: BonusDeck[] = [
  { level: "A1", ids: ids("a", 12) },
  { level: "A2", ids: ids("b", 3) },
  { level: "B1", ids: ids("c", 2) },
  { level: "B2", ids: ids("d", 2) },
];
const days = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("config", () => {
  it("the unlock days are the ends of the course phases, one per deck, increasing", () => {
    expect(BONUS_UNLOCK_AFTER_DAY).toEqual({ A1: 60, A2: 150, B1: 270, B2: 365 });
    expect(BONUS_BATCH_SIZE).toBe(10);
  });
  it("bonusFileLevel reads the deck level from a bonus file path only", () => {
    expect(bonusFileLevel("content/vocab/oxford-3000-bonus/b2.json")).toBe("B2");
    expect(bonusFileLevel("vocab/oxford-3000-bonus/a1.json")).toBe("A1");
    expect(bonusFileLevel("content/vocab/oxford-3000/a1.json")).toBeNull();
    expect(bonusFileLevel("content/vocab/oxford-3000-bonus/c1.json")).toBeNull();
  });
});

describe("isDeckUnlocked", () => {
  it("opens when the lesson of the unlock day is finished (not before), whatever the previous deck", () => {
    expect(isDeckUnlocked("A1", new Set(days(59)))).toBe(false);
    expect(isDeckUnlocked("A1", new Set(days(60)))).toBe(true);
    expect(isDeckUnlocked("A2", new Set([150]))).toBe(true);
    expect(isDeckUnlocked("B2", new Set(days(364)))).toBe(false);
    expect(isDeckUnlocked("B2", new Set([365]))).toBe(true);
  });
});

describe("deckStatuses", () => {
  it("one row per level, lowest first, with learned / total and the lock", () => {
    const learned = new Set(["v-a1", "v-a2", "v-b3", "v-unrelated"]);
    expect(deckStatuses(DECKS, days(150), learned)).toEqual([
      { level: "A1", total: 12, learned: 2, unlocked: true, unlockAfterDay: 60 },
      { level: "A2", total: 3, learned: 1, unlocked: true, unlockAfterDay: 150 },
      { level: "B1", total: 2, learned: 0, unlocked: false, unlockAfterDay: 270 },
      { level: "B2", total: 2, learned: 0, unlocked: false, unlockAfterDay: 365 },
    ]);
  });
  it("a level without a deck file is a row with total 0", () => {
    expect(deckStatuses([], [], new Set()).map((s) => [s.level, s.total])).toEqual([["A1", 0], ["A2", 0], ["B1", 0], ["B2", 0]]);
  });
});

describe("nextBatch", () => {
  it("the next words of the lowest unlocked deck that is not finished, in file order, at most the batch size", () => {
    expect(nextBatch(DECKS, days(60), new Set())).toEqual({ level: "A1", ids: ids("a", 10) });
    expect(nextBatch(DECKS, days(60), new Set(["v-a1", "v-a3"]))).toEqual({ level: "A1", ids: ["v-a2", ...ids("a", 12).slice(3, 12)] });
  });
  it("a short remainder is a short batch; a finished deck moves on to the next unlocked one", () => {
    expect(nextBatch(DECKS, days(60), new Set(ids("a", 10)))).toEqual({ level: "A1", ids: ["v-a11", "v-a12"] });
    expect(nextBatch(DECKS, days(150), new Set(ids("a", 12)))).toEqual({ level: "A2", ids: ids("b", 3) });
  });
  it("a higher deck can be learned before a lower one is finished only by finishing the lower one: lowest first", () => {
    expect(nextBatch(DECKS, days(365), new Set())?.level).toBe("A1");
  });
  it("null when nothing is unlocked or every unlocked deck is finished", () => {
    expect(nextBatch(DECKS, days(59), new Set())).toBeNull();
    expect(nextBatch(DECKS, days(60), new Set(ids("a", 12)))).toBeNull();
  });
  it("the size can be given", () => {
    expect(nextBatch(DECKS, days(60), new Set(), 3)).toEqual({ level: "A1", ids: ids("a", 3) });
  });
});
