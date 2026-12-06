import { describe, expect, it } from "vitest";
import { gradeExercise } from "@/lib/answers/grade";
import { exerciseSchema } from "@/lib/content/schema";
import { GENERATED_ID_PATTERN, generatedId, isGeneratedId, matchItem, spellItem, useItem } from "./generated";

describe("generated vocab items", () => {
  it("builds stable ids; a match id does not depend on the order of its words", () => {
    expect(generatedId("spell", ["v-cat"])).toBe("g.spell.v-cat");
    expect(generatedId("use", ["v-ice-cream"])).toBe("g.use.v-ice-cream");
    expect(generatedId("match", ["v-dog", "v-cat"])).toBe(generatedId("match", ["v-cat", "v-dog"]));
    expect(generatedId("match", ["v-dog", "v-cat"])).toBe("g.match.v-cat.v-dog");
  });

  it("recognises generated ids and never a lesson or checkpoint id", () => {
    expect(isGeneratedId("g.spell.v-cat")).toBe(true);
    expect(isGeneratedId("g.match.v-cat.v-dog")).toBe(true);
    expect(isGeneratedId("d001-vocab-01")).toBe(false);
    expect(isGeneratedId("g.spell.")).toBe(false);
    expect(isGeneratedId("g.write.v-cat")).toBe(false);
    expect(GENERATED_ID_PATTERN.test("g.spell.v-cat.v-dog.x")).toBe(false);
  });

  it("generates exercises of the existing types that pass the lesson schema apart from the id", () => {
    const items = [spellItem("v-cat", 3), useItem("v-cat", "cat", 3), matchItem([{ id: "v-cat", day: 3 }, { id: "v-dog", day: 5 }])];
    for (const it of items) {
      const r = exerciseSchema.safeParse({ ...it.exercise, id: "d001-vocab-01" });
      expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
      expect(isGeneratedId(it.id)).toBe(true);
      expect(it.exercise.id).toBe(it.id);
    }
    expect(items.map((i) => i.exercise.type)).toEqual(["spell_word", "use_in_sentence", "vocab_match"]);
  });

  it("marks what can be graded, and the day of a match is its latest word's day", () => {
    expect(spellItem("v-cat", 3).graded).toBe(true);
    expect(useItem("v-cat", "cat", 3).graded).toBe(false);
    const m = matchItem([{ id: "v-cat", day: 3 }, { id: "v-dog", day: 5 }]);
    expect(m.graded).toBe(true);
    expect(m.day).toBe(5);
  });

  it("orders easy to hard: match before spell before writing a sentence", () => {
    const m = matchItem([{ id: "v-cat", day: 3 }, { id: "v-dog", day: 5 }]);
    expect(m.difficulty).toBeLessThan(spellItem("v-cat", 3).difficulty);
    expect(spellItem("v-cat", 3).difficulty).toBeLessThan(useItem("v-cat", "cat", 3).difficulty);
  });

  it("is graded by the same grader as lessons", () => {
    const words = (id: string) => (id === "v-cat" ? { word: "cat", spellings: ["cat"] } : null);
    expect(gradeExercise(spellItem("v-cat", 3).exercise, { kind: "text", text: "cat" }, words)).toMatchObject({ correct: true, score: 1 });
    const m = matchItem([{ id: "v-cat", day: 3 }, { id: "v-dog", day: 5 }]);
    expect(gradeExercise(m.exercise, { kind: "match", pairs: { "v-cat": "v-cat", "v-dog": "v-dog" } })).toMatchObject({ correct: true, score: 1 });
  });
});
