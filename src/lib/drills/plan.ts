// One round of a weakness: the drill (8-12 items) and the retest (8 graded items not in any drill of the day so far).
// Rounds of one day use the pool in order without reuse, so a new round after a failed retest gets new items. Pure.
import { DRILL_MAX_ITEMS, DRILL_MIN_ITEMS, RETEST_ITEMS } from "@/lib/progress/config";
import type { DrillItem } from "./types";

export type RoundPlan = { drill: DrillItem[]; retest: DrillItem[] };

const easyFirst = (items: DrillItem[]) => items.map((it, i) => ({ it, i })).sort((a, b) => a.it.difficulty - b.it.difficulty || a.i - b.i).map((x) => x.it);

/**
 * Round `round` (0 = the first of the day) from a pool in priority order, or null when the pool cannot fill it honestly:
 * fewer than 8 drill items, or fewer than 8 graded items left for the retest. Never pads with repeats.
 */
export function planRound(pool: readonly DrillItem[], round: number): RoundPlan | null {
  let rest = [...pool];
  for (let r = 0; ; r++) {
    // the drill may take graded items only while 8 graded ones stay for the retest
    const budget = rest.filter((i) => i.graded).length - RETEST_ITEMS;
    if (budget < 0) return null;
    const drill: DrillItem[] = [];
    let gradedTaken = 0;
    for (const it of rest) {
      if (drill.length >= DRILL_MAX_ITEMS) break;
      if (!it.graded) drill.push(it);
      else if (gradedTaken < budget) {
        drill.push(it);
        gradedTaken += 1;
      }
    }
    if (drill.length < DRILL_MIN_ITEMS) return null;
    const inDrill = new Set(drill.map((i) => i.id));
    const retest = rest.filter((i) => i.graded && !inDrill.has(i.id)).slice(0, RETEST_ITEMS);
    if (r >= round) return { drill: easyFirst(drill), retest: easyFirst(retest) };
    const used = new Set([...inDrill, ...retest.map((i) => i.id)]);
    rest = rest.filter((i) => !used.has(i.id));
  }
}
