// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lessonSchema } from "@/lib/content/schema";
import { canonicalAnswer, matchesAny } from "./equivalents";
import { gradeExercise } from "./grade";
import { normalizeAnswer } from "./normalize";

describe("closed compound spellings fold in grading (smartphone = smart phone, website = web site)", () => {
  it("folds both directions, plurals too", () => {
    expect(matchesAny("Ray uses a smartphone", ["Ray uses a smart phone"])).toBe(true);
    expect(matchesAny("Ray uses a smart phone", ["Ray uses a smartphone"])).toBe(true);
    expect(matchesAny("They have smartphones", ["They have smart phones"])).toBe(true);
    expect(matchesAny("Check the website", ["Check the web site"])).toBe(true);
    expect(canonicalAnswer(normalizeAnswer("a smart phone"))).toBe("a smartphone");
  });
  it("leaves other words alone and is off with strict", () => {
    expect(canonicalAnswer(normalizeAnswer("a smart new phone"))).toBe("a smart new phone");
    expect(canonicalAnswer(normalizeAnswer("he is smart"))).toBe("he is smart");
    expect(matchesAny("Ray uses a smartphone", ["Ray uses a smart phone"], { strict: true })).toBe(false);
  });
  it("the real item d306-write-04 grades smartphone as correct (one grader for device and server)", () => {
    const lesson = lessonSchema.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../content/lessons/day-306.json"), "utf8")));
    const ex = lesson.sections.flatMap((s) => s.exercises).find((e) => e.id === "d306-write-04")!;
    for (const t of ["Although Ray does not like technology, he uses a smartphone every day", "Ray uses his smartphone every day although he does not like technology"]) expect(gradeExercise(ex, { kind: "text", text: t }), t).toEqual({ correct: true, score: 1 });
  });
});
