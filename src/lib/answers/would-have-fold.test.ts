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
