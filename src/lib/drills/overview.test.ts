import { describe, expect, it } from "vitest";
import { attempt, daysAgo, NOW } from "@/lib/progress/test-utils";
import { weaknessTag, type Weakness } from "@/lib/progress/weakness";
import type { AttemptLike } from "@/lib/progress/types";
import { nextSteps, weakPointEntries } from "./overview";

const TZ = "Asia/Bangkok";
const TODAY = "2026-06-15"; // NOW is 12:00 in Bangkok

/** `wrong` of `total` lesson attempts wrong on a dictation exercise, a minute apart, ending at `at`. */
const lessons = (wrong: number, total: number, over: Partial<AttemptLike> = {}, at = daysAgo(1)) =>
  Array.from({ length: total }, (_, i) => attempt({ exerciseType: "dictation", skill: "listening", correct: i >= wrong, createdAt: new Date(at.getTime() - i * 60_000), ...over }));

const retest = (w: Weakness, sessionId: string, right: number, at: Date) =>
  Array.from({ length: 8 }, (_, i) => attempt({ source: "retest", sessionId, tags: [weaknessTag(w)], correct: i < right, createdAt: new Date(at.getTime() + i * 1000) }));

describe("nextSteps", () => {
  it("offers the right next action per status", () => {
    expect(nextSteps({ angle: "skill", status: "not_started", passedOn: null }, TODAY, "ok")).toEqual({ primary: "drill", secondary: null, note: null });
    expect(nextSteps({ angle: "skill", status: "in_progress", passedOn: null }, TODAY, "ok")).toEqual({ primary: "retest", secondary: "drill", note: null });
    expect(nextSteps({ angle: "skill", status: "awaiting_retest", passedOn: "2026-06-14" }, TODAY, "ok")).toEqual({ primary: "retest", secondary: "drill", note: null });
    expect(nextSteps({ angle: "skill", status: "awaiting_retest", passedOn: TODAY }, TODAY, "ok")).toEqual({ primary: null, secondary: "drill", note: "tomorrow" });
  });

  it("a sound with a drill file is played like any other point; one without a file says there is no sound drill yet", () => {
    expect(nextSteps({ angle: "phoneme", status: "not_started", passedOn: null }, TODAY, "ok")).toEqual({ primary: "drill", secondary: null, note: null });
    expect(nextSteps({ angle: "phoneme", status: "in_progress", passedOn: null }, TODAY, "ok")).toEqual({ primary: "retest", secondary: "drill", note: null });
    expect(nextSteps({ angle: "phoneme", status: "not_started", passedOn: null }, TODAY, "sound")).toEqual({ primary: null, secondary: null, note: "sound" });
  });

  it("offers nothing to start when the content cannot fill a session", () => {
    expect(nextSteps({ angle: "vocab", status: "in_progress", passedOn: null }, TODAY, "not_enough")).toEqual({ primary: null, secondary: null, note: "not_enough" });
    // "tomorrow" still says tomorrow, whatever today's round can hold
    expect(nextSteps({ angle: "vocab", status: "awaiting_retest", passedOn: TODAY }, TODAY, "not_enough")).toEqual({ primary: null, secondary: null, note: "tomorrow" });
  });

  it("a point found only today: its drill is ready tomorrow (sets are built from what happened before the day began)", () => {
    expect(nextSteps({ angle: "skill", status: "not_started", passedOn: null }, TODAY, "new_today")).toEqual({ primary: null, secondary: null, note: "new_today" });
  });
});

describe("weakPointEntries", () => {
  const dictation: Weakness = { angle: "exerciseType", key: "dictation" };

  it("lists the weak points with their tag, retest scores and actions, and marks at most 2 recommended", () => {
    const attempts = [
      ...lessons(4, 5), // dictation + listening weak
      ...lessons(3, 5, { exerciseType: "arrange_words", skill: "writing" }), // arrange_words + writing weak
    ];
    const { today, points } = weakPointEntries({ attempts, now: NOW, timeZone: TZ, available: () => "ok" });
    expect(today).toBe(TODAY);
    expect(points.map((p) => `${p.angle}:${p.key}`)).toEqual(["exerciseType:dictation", "exerciseType:arrange_words", "skill:listening", "skill:writing"]);
    expect(points.filter((p) => p.recommended)).toHaveLength(2);
    expect(points[0]).toMatchObject({ tag: weaknessTag(dictation), status: "not_started", primary: "drill", retests: [] });
  });

  it("asks whether today's round of a sound can be played, like any other point", () => {
    const attempts = lessons(4, 5, { tags: ["phoneme:th"] });
    const asked: string[] = [];
    const { points } = weakPointEntries({ attempts, now: NOW, timeZone: TZ, available: (w) => (asked.push(w.key), w.angle === "phoneme" ? "sound" : "ok") });
    expect(asked).toContain("phoneme:th");
    expect(points.find((p) => p.key === "phoneme:th")).toMatchObject({ primary: null, note: "sound" });
  });

  it("shows the retest scores of a point, oldest first", () => {
    const attempts = [...lessons(4, 5), ...retest(dictation, "s1", 5, daysAgo(0.1))];
    const p = weakPointEntries({ attempts, now: NOW, timeZone: TZ, available: () => "ok" }).points.find((x) => x.key === "dictation")!;
    expect(p.status).toBe("in_progress");
    expect(p.retests.map((r) => r.score)).toEqual([5 / 8]);
  });

  it("lists fixed weak points separately", () => {
    const attempts = [...lessons(4, 5, {}, daysAgo(3)), ...retest(dictation, "s1", 8, daysAgo(2)), ...retest(dictation, "s2", 8, daysAgo(1))];
    const r = weakPointEntries({ attempts, now: NOW, timeZone: TZ, available: () => "ok" });
    expect(r.points.some((p) => p.key === "dictation")).toBe(false);
    expect(r.fixed.map((f) => f.key)).toEqual(["dictation"]);
    expect(r.fixed[0].retests).toHaveLength(2);
  });
});
