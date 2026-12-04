import { describe, expect, it } from "vitest";
import { estimateCefr } from "./cefr";
import { CEFR_REQUIREMENTS } from "./config";
import type { CheckpointResultLike, ProgressLike } from "./types";

const done = (day: number, score: number | null = null): ProgressLike => ({
  day,
  status: "done",
  score,
  completedAt: new Date("2026-01-01T00:00:00Z"),
});
const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => done(from + i));
const cp = (afterDay: number, score: number): CheckpointResultLike => ({ afterDay, score });

describe("estimateCefr: the level comes from checkpoint RESULTS, not from the lesson score of the checkpoint day", () => {
  it("preA1 with nothing done and progressing towards A1", () => {
    expect(estimateCefr(0, [], [])).toEqual({ level: "preA1", next: "A1", percentToNext: 0 });
  });

  // plan 3b test 1
  it("day 60 done with a 100% lesson score but no checkpoint result stays preA1", () => {
    expect(estimateCefr(310, days(1, 60).map((p) => (p.day === 60 ? done(60, 1) : p)), []).level).toBe("preA1");
  });

  // plan 3b test 2
  it("a result of 0.7 and 310 words give A1; 309 words or 0.69 do not", () => {
    expect(estimateCefr(310, days(1, 60), [cp(60, 0.7)]).level).toBe("A1");
    expect(estimateCefr(309, days(1, 60), [cp(60, 0.7)]).level).toBe("preA1");
    expect(estimateCefr(310, days(1, 60), [cp(60, 0.69)]).level).toBe("preA1");
  });

  // plan 3b test 3
  it("two sittings (0.5 then 0.8) pass: any sitting at the pass mark is enough, in either order", () => {
    expect(estimateCefr(310, days(1, 60), [cp(60, 0.5), cp(60, 0.8)]).level).toBe("A1");
    expect(estimateCefr(310, days(1, 60), [cp(60, 0.8), cp(60, 0.5)]).level).toBe("A1");
    expect(estimateCefr(310, days(1, 60), [cp(60, 0.5), cp(60, 0.6)]).level).toBe("preA1");
  });

  // plan 3b test 4
  it("everything but the checkpoint: percentToNext is 99, never 100 (100% means really passed)", () => {
    expect(estimateCefr(310, days(1, 60), [])).toMatchObject({ level: "preA1", next: "A1", percentToNext: 99 });
    expect(estimateCefr(9999, days(1, 60), [cp(60, 0.69)]).percentToNext).toBe(99);
  });

  it("a result for another checkpoint day does not pass this one", () => {
    expect(estimateCefr(310, days(1, 60), [cp(30, 1), cp(90, 1)]).level).toBe("preA1");
  });

  it("a result does not need the lesson of its day to be in `progress`", () => {
    expect(estimateCefr(710, [], [cp(150, 0.9)]).level).toBe("A2");
  });

  it("takes the highest level meeting both conditions", () => {
    const p = days(1, 150);
    const results = [cp(60, 0.8), cp(150, 0.7)];
    expect(estimateCefr(710, p, results).level).toBe("A2");
    expect(estimateCefr(709, p, results).level).toBe("A1");
    const all = [cp(60, 0.9), cp(150, 0.9), cp(270, 0.9), cp(360, 0.7)];
    expect(estimateCefr(1630, days(1, 360), all)).toMatchObject({ level: "B1", next: null, percentToNext: null });
    expect(estimateCefr(1239, days(1, 270), all.slice(0, 3)).level).toBe("A2");
    expect(estimateCefr(1240, days(1, 270), all.slice(0, 3)).level).toBe("A2+");
  });

  it("uses the pass mark with a small epsilon and ignores non-finite scores", () => {
    expect(estimateCefr(310, days(1, 60), [cp(60, 0.7 - 1e-10)]).level).toBe("A1");
    expect(estimateCefr(310, days(1, 60), [cp(60, 0.699)]).level).toBe("preA1");
    expect(estimateCefr(310, days(1, 60), [cp(60, Number.NaN)]).level).toBe("preA1");
    expect(estimateCefr(310, days(1, 60), [cp(60, Number.POSITIVE_INFINITY)]).level).toBe("preA1");
  });

  it("ignores a progress row that is not done", () => {
    const p: ProgressLike[] = [...days(1, 59), { day: 60, status: "in_progress", score: null, completedAt: null }];
    expect(estimateCefr(310, p, []).percentToNext).toBe(98); // 59/60
  });
});

describe("estimateCefr: progress towards the next level", () => {
  it("is the smaller of vocab and lesson progress, rounded down", () => {
    expect(estimateCefr(200, days(1, 30), []).percentToNext).toBe(50);
    expect(estimateCefr(100, days(1, 30), []).percentToNext).toBe(32); // min(100/310 = 32.3%, 30/60 = 50%)
    expect(estimateCefr(309, days(1, 6), []).percentToNext).toBe(10);
    expect(estimateCefr(309, days(1, 59), []).percentToNext).toBe(98);
  });

  it("counts the lessons up to and including the checkpoint day, but caps at 99 until its checkpoint is passed", () => {
    expect(estimateCefr(310, days(1, 60), []).percentToNext).toBe(99);
    expect(estimateCefr(310, days(1, 59), []).percentToNext).toBe(98);
  });

  it("caps vocab progress at 100% and counts days only up to the next checkpoint day", () => {
    expect(estimateCefr(9999, days(1, 30), []).percentToNext).toBe(50);
    // A1 reached; the next target is A2 (day 150): days 1..60 count towards it
    expect(estimateCefr(310, days(1, 60), [cp(60, 0.7)])).toMatchObject({ level: "A1", next: "A2", percentToNext: 40 }); // min(310/710 = 43.7%, 60/150 = 40%)
  });

  it("the lesson score of a checkpoint day has no say any more", () => {
    const withScore = days(1, 60).map((p) => (p.day === 60 ? done(60, 1) : p));
    expect(estimateCefr(310, withScore, [cp(60, 0.7)])).toEqual(estimateCefr(310, days(1, 60), [cp(60, 0.7)]));
  });
});

// Owner decision 2026-12-03 (docs/CURRICULUM.md 7.5 item 5): the course teaches ~2,040 words, so B2 is out of reach;
// after day 270 the estimate is "A2+" and the top level is "B1" (checkpoint after day 360 + 1,630 known words).
describe("estimateCefr: ladder capped at B1 (A2+ after day 270, never B2)", () => {
  const upTo270 = [cp(60, 0.9), cp(150, 0.9), cp(270, 0.9)];

  it("the ladder is A1, A2, A2+, B1 and every step needs a later checkpoint and more words", () => {
    expect(CEFR_REQUIREMENTS.map((r) => [r.level, r.checkpointDay, r.minKnownWords])).toEqual([
      ["A1", 60, 310],
      ["A2", 150, 710],
      ["A2+", 270, 1240],
      ["B1", 360, 1630],
    ]);
    for (let i = 1; i < CEFR_REQUIREMENTS.length; i++) {
      expect(CEFR_REQUIREMENTS[i].checkpointDay).toBeGreaterThan(CEFR_REQUIREMENTS[i - 1].checkpointDay);
      expect(CEFR_REQUIREMENTS[i].minKnownWords).toBeGreaterThan(CEFR_REQUIREMENTS[i - 1].minKnownWords);
    }
  });

  it("passing the checkpoint after day 270 with 1,240 known words gives A2+, heading for B1", () => {
    expect(estimateCefr(1240, days(1, 270), upTo270)).toMatchObject({ level: "A2+", next: "B1" });
    expect(estimateCefr(1240, days(1, 270), [cp(60, 0.9), cp(150, 0.9), cp(270, 0.69)]).level).toBe("A2");
  });

  it("progress from A2+ to B1 counts days up to 360 and words up to 1,630, capped at 99 until the day-360 checkpoint", () => {
    // min(1240/1630 = 76.07%, 270/360 = 75%) = 75
    expect(estimateCefr(1240, days(1, 270), upTo270).percentToNext).toBe(75);
    expect(estimateCefr(9999, days(1, 360), upTo270).percentToNext).toBe(99);
    // the not-yet-written checkpoints after days 300 and 330 have no say
    expect(estimateCefr(9999, days(1, 360), [...upTo270, cp(300, 1), cp(330, 1)])).toMatchObject({ level: "A2+", percentToNext: 99 });
  });

  it("B1 is the top: no next level and no percentage, however many words are known", () => {
    const all = [...upTo270, cp(360, 0.7)];
    expect(estimateCefr(1629, days(1, 360), all).level).toBe("A2+");
    expect(estimateCefr(3000, days(1, 365), all)).toEqual({ level: "B1", next: null, percentToNext: null });
  });

  it("never gives B2: 2,400+ words with every checkpoint passed is still B1", () => {
    const every = [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360].map((d) => cp(d, 1));
    expect(estimateCefr(2400, days(1, 365), every).level).toBe("B1");
    expect(CEFR_REQUIREMENTS.map((r) => r.level as string)).not.toContain("B2");
  });

  it("a checkpoint that does not exist yet (no result rows) simply means its gate is not passed", () => {
    expect(estimateCefr(2000, days(1, 365), [cp(60, 0.9), cp(150, 0.9)])).toMatchObject({ level: "A2", next: "A2+", percentToNext: 99 });
  });
});
