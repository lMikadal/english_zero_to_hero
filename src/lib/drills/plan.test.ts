import { describe, expect, it } from "vitest";
import { DRILL_MAX_ITEMS, DRILL_MIN_ITEMS, RETEST_ITEMS } from "@/lib/progress/config";
import { planRound } from "./plan";
import { dictation, repeat } from "./test-fixtures";
import type { DrillItem } from "./types";

/** n items in priority order; `graded` false makes self-rated ones. Difficulty runs backwards so sorting is visible. */
function pool(n: number, graded = true, from = 0): DrillItem[] {
  return Array.from({ length: n }, (_, i) => {
    const exercise = graded ? dictation(1, from + i + 1) : repeat(1, from + i + 1);
    return { id: exercise.id, exercise, section: { skill: "listening", title: { en: "L", th: "ฟัง" } }, day: 1, graded, difficulty: 1000 - from - i };
  });
}

const ids = (items: readonly DrillItem[]) => items.map((i) => i.id);

describe("planRound", () => {
  it("needs 8 drill items and 8 more graded items for the retest: 15 is not enough, 16 is", () => {
    expect(planRound(pool(15), 0)).toBeNull();
    const plan = planRound(pool(16), 0)!;
    expect(plan.drill).toHaveLength(DRILL_MIN_ITEMS);
    expect(plan.retest).toHaveLength(RETEST_ITEMS);
  });

  it("never puts a drill item in the retest and never repeats an item", () => {
    const plan = planRound(pool(30), 0)!;
    expect(plan.drill).toHaveLength(DRILL_MAX_ITEMS);
    const all = [...ids(plan.drill), ...ids(plan.retest)];
    expect(new Set(all).size).toBe(all.length);
  });

  it("gives the drill the items first in priority, the retest the next graded ones", () => {
    const p = pool(20);
    const plan = planRound(p, 0)!;
    expect(new Set(ids(plan.drill))).toEqual(new Set(ids(p.slice(0, 12))));
    expect(new Set(ids(plan.retest))).toEqual(new Set(ids(p.slice(12, 20))));
  });

  it("sorts each set easy to hard", () => {
    const plan = planRound(pool(20), 0)!;
    for (const set of [plan.drill, plan.retest]) {
      for (let i = 1; i < set.length; i++) expect(set[i].difficulty).toBeGreaterThanOrEqual(set[i - 1].difficulty);
    }
  });

  it("keeps self-rated items out of the retest but lets the drill use them", () => {
    const p = [...pool(4, false), ...pool(12, true, 10)];
    const plan = planRound(p, 0)!;
    expect(plan.retest.every((i) => i.graded)).toBe(true);
    expect(plan.drill.filter((i) => !i.graded)).toHaveLength(4);
    expect(plan.drill).toHaveLength(8);
  });

  it("is null when only self-rated items are left for the retest", () => {
    expect(planRound([...pool(20, false), ...pool(7, true, 30)], 0)).toBeNull();
  });

  it("a later round of the same day uses new items for both the drill and the retest", () => {
    const p = pool(40);
    const r0 = planRound(p, 0)!;
    const r1 = planRound(p, 1)!;
    const used = new Set([...ids(r0.drill), ...ids(r0.retest)]);
    expect([...ids(r1.drill), ...ids(r1.retest)].some((id) => used.has(id))).toBe(false);
    expect(planRound(p, 2)).toBeNull(); // 40 items cover two rounds of 12 + 8
  });

  it("is deterministic", () => {
    expect(planRound(pool(30), 0)).toEqual(planRound(pool(30), 0));
  });
});
