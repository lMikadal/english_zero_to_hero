// A retest counts only when all 8 items are answered. An item the player cannot show ("ยังไม่รองรับ", skippable) would leave
// the round unfinished for the day, so every exercise a retest can pick (the graded ones) must be playable.
import { describe, expect, it } from "vitest";
import { canPlay } from "@/components/exercises/registry";
import { isRetryable } from "@/lib/answers/grade";
import { getLesson } from "@/lib/content/repo";
import { matchItem, spellItem, useItem } from "./generated";

describe("retest items are always playable", () => {
  it("every graded exercise of the real lessons has a component and can be played", () => {
    const stuck: string[] = [];
    let graded = 0;
    for (let day = 1; day <= 365; day++) {
      for (const section of getLesson(day)?.sections ?? []) {
        for (const exercise of section.exercises) {
          if (!isRetryable(exercise.type)) continue;
          graded += 1;
          if (!canPlay(exercise)) stuck.push(exercise.id);
        }
      }
    }
    expect(graded).toBeGreaterThan(1000);
    expect(stuck).toEqual([]);
  });

  it("the items a vocabulary drill builds itself are playable too", () => {
    const items = [spellItem("v-hello", 1), useItem("v-hello", "hello", 1), matchItem([{ id: "v-hello", day: 1 }, { id: "v-name", day: 1 }, { id: "v-cat", day: 2 }])];
    expect(items.filter((i) => !canPlay(i.exercise)).map((i) => i.exercise.type)).toEqual([]);
  });
});
