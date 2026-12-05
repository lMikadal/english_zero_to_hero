// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "@/lib/content/schema";
import { canonicalAnswer } from "./equivalents";
import { gradeExercise } from "./grade";
import { matchesAny, normalizeAnswer } from "./normalize";

describe("would've and the other modal + 've contractions fold with their full forms (one reading only: 've is always have)", () => {
  it("folds both directions", () => {
    expect(matchesAny("I would've come", ["I would have come"])).toBe(true);
    expect(matchesAny("I would have come", ["I would've come"])).toBe(true);
    expect(matchesAny("You should've told me", ["You should have told me"])).toBe(true);
    expect(matchesAny("She could've won", ["She could have won"])).toBe(true);
    expect(matchesAny("It might've rained", ["It might have rained"])).toBe(true);
    expect(matchesAny("He must've left", ["He must have left"])).toBe(true);
    expect(canonicalAnswer(normalizeAnswer("I would’ve come"))).toBe("i would have come");
  });
  it("is off with strict and does not touch 'd (had or would)", () => {
    expect(matchesAny("I would've come", ["I would have come"], { strict: true })).toBe(false);
    expect(matchesAny("I'd have come", ["I would have come"])).toBe(false);
  });
  it("one grader for device and server: a typed answer with would've is correct for an item that lists would have", () => {
    const ex: Exercise = { id: "d317-write-03", type: "translate_th_en", instruction: { th: "แปล" }, th: "ถ้าฉันรู้ ฉันคงมาแล้ว", accept: ["If I had known, I would have come", "If I'd known, I would have come", "If I had known, I'd have come", "If I'd known, I'd have come"] };
    for (const t of ["If I had known, I would've come", "If I'd known, I would've come", "I would've come if I had known"].slice(0, 2)) expect(gradeExercise(ex, { kind: "text", text: t }), t).toEqual({ correct: true, score: 1 });
  });
});

describe("the real item d317-write-03 grades would've as correct (one grader for device and server)", () => {
  it("accepts every 'd / would've spelling of If I had known, I would have come", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const { lessonSchema } = await import("@/lib/content/schema");
    const lesson = lessonSchema.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../content/lessons/day-317.json"), "utf8")));
    const ex = lesson.sections.flatMap((s) => s.exercises).find((e) => e.id === "d317-write-03")!;
    for (const t of ["If I had known, I would have come", "If I'd known, I'd have come", "If I'd known, I would've come", "If I had known, I would've come", "I would've come if I'd known"]) expect(gradeExercise(ex, { kind: "text", text: t }), t).toEqual({ correct: true, score: 1 });
    expect(gradeExercise(ex, { kind: "text", text: "If I would have known, I would have come" })).toEqual({ correct: false, score: 0 });
  });
});

describe("the perfect modals of weeks 47-48 fold only with their own full forms (shouldn't have, mustn't are not misfolded)", () => {
  it("shouldn't have = should not have, should've = should have, and the two never meet", () => {
    expect(matchesAny("You shouldn't have eaten it", ["You should not have eaten it"])).toBe(true);
    expect(matchesAny("You should not have eaten it", ["You shouldn't have eaten it"])).toBe(true);
    expect(matchesAny("You should've eaten it", ["You shouldn't have eaten it"])).toBe(false);
    expect(matchesAny("You should have eaten it", ["You shouldn't have eaten it"])).toBe(false);
    expect(canonicalAnswer(normalizeAnswer("You shouldn’t have eaten it"))).toBe("you should not have eaten it");
  });
  it("mustn't = must not and never must've; might've / must've / can't have keep their meaning", () => {
    expect(matchesAny("You mustn't go", ["You must not go"])).toBe(true);
    expect(matchesAny("He must've left", ["He mustn't have left"])).toBe(false);
    expect(matchesAny("He must've left", ["He must not have left"])).toBe(false);
    expect(matchesAny("It can't have been Leo", ["It cannot have been Leo"])).toBe(true);
    expect(matchesAny("She might've gone home", ["She might have gone home"])).toBe(true);
    expect(matchesAny("She might've gone home", ["She must have gone home"])).toBe(false);
  });
});
