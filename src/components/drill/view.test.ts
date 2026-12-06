import { describe, expect, it } from "vitest";
import { drillHref, explanationTh, NOTE_TH, retestOutcome, STATUS_LABEL_TH } from "./view";

const TAG = "weakness:exerciseType:dictation";

describe("drillHref", () => {
  it("puts the weakness tag in the query, encoded", () => {
    expect(drillHref(TAG, "drill")).toBe("/weak-points/drill?w=weakness%3AexerciseType%3Adictation");
    expect(drillHref(TAG, "retest")).toBe("/weak-points/retest?w=weakness%3AexerciseType%3Adictation");
  });
});

describe("Thai texts", () => {
  it("has a label for every status and note, and an explanation for every angle", () => {
    expect(Object.values(STATUS_LABEL_TH)).toEqual(["ยังไม่เริ่ม", "กำลังแก้", "รอทดสอบซ้ำ", "แก้ได้แล้ว"]);
    for (const t of Object.values(NOTE_TH)) expect(t).toMatch(/[฀-๿]/);
    for (const angle of ["phoneme", "vocab", "exerciseType", "skill"] as const) expect(explanationTh(angle)).toMatch(/[฀-๿]/);
  });
});

describe("retestOutcome", () => {
  const right = (n: number, total = 8) => Array.from({ length: total }, (_, i) => (i < n ? 1 : 0));

  it("passes at 7 of 8 and not at 6 of 8, with the same rule as the status formula", () => {
    expect(retestOutcome(right(7), TAG, null, "2026-06-15")).toMatchObject({ graded: 8, right: 7, passed: true, verdict: "again_another_day" });
    expect(retestOutcome(right(6), TAG, null, "2026-06-15")).toMatchObject({ graded: 8, right: 6, passed: false, verdict: "practice_again" });
  });

  it("is fixed when it passes on a different day from the last pass", () => {
    expect(retestOutcome(right(8), TAG, "2026-06-14", "2026-06-15").verdict).toBe("fixed");
    expect(retestOutcome(right(8), TAG, "2026-06-15", "2026-06-15").verdict).toBe("again_another_day");
  });

  it("ignores self-rated answers and cannot pass with fewer than 5 graded answers", () => {
    expect(retestOutcome([1, 1, 1, 1, null, null], TAG, null, "2026-06-15")).toMatchObject({ graded: 4, passed: false });
  });
});
