import { describe, expect, it } from "vitest";
import { estimatePace } from "./pace";
import { lessonPlan } from "./lesson-plan";

const done = (n: number, completedAt: Date) => Array.from({ length: n }, (_, i) => ({ day: i + 1, status: "done" as const, score: 1, completedAt }));
const NOW = new Date("2026-11-25T10:00:00.000Z"); // 17:00 on 25 Nov in Bangkok

describe("lessonPlan (docs/PROGRESS.md section 5, the part the lesson summary shows)", () => {
  it("is estimatePace's own answer, nothing recomputed: status, days behind, projected finish", () => {
    for (const [startDate, lessons] of [["2026-11-25", 1], ["2026-11-20", 3], ["2026-11-01", 5], ["2026-10-01", 40]] as const) {
      const input = { startDate, now: NOW, timeZone: "Asia/Bangkok", progress: done(lessons, NOW) };
      const pace = estimatePace(input);
      expect(lessonPlan(input), startDate).toEqual({
        status: pace.status, daysBehind: pace.daysBehind, projectedFinish: pace.projectedFinish.kind === "date" ? pace.projectedFinish.date : null,
      });
    }
  });

  it("on track: day 1 finished on the start date (today's lesson is never late)", () => {
    expect(lessonPlan({ startDate: "2026-11-25", now: NOW, timeZone: "Asia/Bangkok", progress: done(1, NOW) })).toMatchObject({ status: "on_track", daysBehind: -1 });
  });

  it("slightly behind: 1 to 3 days", () => {
    // started 20 Nov: should be on day 6; 3 lessons done -> 6 - 3 - 1 = 2
    expect(lessonPlan({ startDate: "2026-11-20", now: NOW, timeZone: "Asia/Bangkok", progress: done(3, NOW) })).toMatchObject({ status: "slightly_behind", daysBehind: 2 });
  });

  it("behind: 4 days or more, with a projected finish date", () => {
    const plan = lessonPlan({ startDate: "2026-11-01", now: NOW, timeZone: "Asia/Bangkok", progress: done(5, NOW) });
    expect(plan).toMatchObject({ status: "behind", daysBehind: 19 });
    expect(plan?.projectedFinish).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("no lesson finished in the last 14 days: the finish date cannot be projected (null), the status still stands", () => {
    const old = new Date("2026-10-01T10:00:00.000Z");
    expect(lessonPlan({ startDate: "2026-10-01", now: NOW, timeZone: "Asia/Bangkok", progress: done(2, old) })).toMatchObject({ status: "behind", projectedFinish: null });
  });

  it("a start date that is not a date gives no plan at all (null) instead of throwing: the summary must never break a completion", () => {
    expect(lessonPlan({ startDate: "soon", now: NOW, timeZone: "Asia/Bangkok", progress: [] })).toBeNull();
  });
});
