// @vitest-environment node
// The real /θ/ drill file (content/drills/phoneme-th.json) as the session builder uses it.
import { describe, expect, it } from "vitest";
import { getPhonemeDrill } from "@/lib/content/repo";
import { buildDrillSession, type DrillData } from "./session";
import { soundLesson } from "./test-fixtures";

const TH = { angle: "phoneme", key: "phoneme:th" } as const;
const file = getPhonemeDrill("th");
const content = { lesson: (d: number) => (d === 15 ? soundLesson(15, "th").lesson : null), word: () => null, phonemeDrill: (c: string) => (c === "th" ? file : null) };
const data = (userId: string): DrillData => ({ userId, timeZone: "Asia/Bangkok", doneDays: [{ day: 15, completedAt: new Date("2026-01-01T00:00:00Z") }], attempts: [], reviews: [] });
const dates = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10));

describe("phoneme-th.json in a session", () => {
  it("has 28 items, 19 graded", () => {
    expect(file?.exercises).toHaveLength(28);
    expect(file?.exercises.filter((e) => e.type !== "repeat_after_me")).toHaveLength(19);
  });

  it("gives round 0 on every date: a drill of 12 with all three types and difficulties, a retest of 8 graded items of both graded types", () => {
    for (const date of dates) {
      const s = buildDrillSession(data("local"), content, TH, date, 0);
      if (!s.ok) throw new Error(`no round 0 on ${date}`);
      expect(s.drill).toHaveLength(12);
      expect(s.retest).toHaveLength(8);
      expect(new Set(s.drill.map((i) => i.exercise.type)).size).toBe(3);
      expect(new Set(s.drill.map((i) => i.difficulty)).size).toBe(3);
      expect(new Set(s.retest.map((i) => i.exercise.type))).toEqual(new Set(["minimal_pair", "listen_choose"]));
    }
  });

  it("never gives a second round in a day (28 items: one round uses 20)", () => {
    for (const date of dates) expect(buildDrillSession(data("local"), content, TH, date, 1)).toEqual({ ok: false, reason: "not_enough" });
  });
});
