import { describe, expect, it } from "vitest";
import {
  activityGrid,
  activityRangeStart,
  buildProgressHistory,
  cumulativeWords,
  historyWeekStarts,
  skillComparison,
  weekStartOf,
  weeklyLessonScores,
} from "./history";
import { attempt, DAY } from "./test-utils";
import type { ProgressLike } from "./types";

// Wednesday 9 Dec 2026, 12:00 in Bangkok. The current week starts Monday 7 Dec.
const NOW = new Date("2026-12-09T05:00:00Z");
const BKK = "Asia/Bangkok";
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const done = (completedAt: Date, score: number | null, day = 1): ProgressLike => ({ day, status: "done", score, completedAt });

describe("weekStartOf (weeks start on Monday)", () => {
  it.each([
    ["2026-12-07", "2026-12-07"], // Monday
    ["2026-12-09", "2026-12-07"], // Wednesday
    ["2026-12-13", "2026-12-07"], // Sunday ends the week
    ["2026-12-14", "2026-12-14"], // next Monday
    ["2027-01-01", "2026-12-28"], // across a year
    ["2028-03-01", "2028-02-28"], // across a leap day
  ])("%s -> %s", (date, monday) => expect(weekStartOf(date)).toBe(monday));
});

describe("historyWeekStarts", () => {
  it("n Mondays, oldest first, ending with the current week", () => {
    expect(historyWeekStarts("2026-12-09", 3)).toEqual(["2026-11-23", "2026-11-30", "2026-12-07"]);
  });
});

describe("activityGrid (8 weeks x 7 days)", () => {
  it("starts 7 weeks before the current Monday (the bound of the activity_days query)", () => {
    expect(activityRangeStart("2026-12-09")).toBe("2026-10-19");
  });

  it("a learner without active days: nothing marked, the days so far counted", () => {
    const g = activityGrid([], "2026-12-09");
    expect(g.weeks).toHaveLength(8);
    expect(g.weeks.map((w) => w.days.length)).toEqual([7, 7, 7, 7, 7, 7, 7, 7]);
    expect(g.weeks[0].start).toBe("2026-10-19");
    expect(g.weeks[0].days[6].date).toBe("2026-10-25");
    expect(g.weeks[7].start).toBe("2026-12-07");
    expect(g.activeDays).toBe(0);
    // 7 full weeks + Monday..Wednesday of this week
    expect(g.elapsedDays).toBe(52);
  });

  it("marks the active days inside the grid, ignores those outside and duplicates, and leaves the days after today as future", () => {
    const g = activityGrid(["2026-10-18", "2026-10-19", "2026-11-11", "2026-11-11", "2026-12-09", "2026-12-10"], "2026-12-09");
    const active = g.weeks.flatMap((w) => w.days).filter((d) => d.active).map((d) => d.date);
    expect(active).toEqual(["2026-10-19", "2026-11-11", "2026-12-09"]);
    expect(g.activeDays).toBe(3);
    const thisWeek = g.weeks[7].days;
    expect(thisWeek.map((d) => d.future)).toEqual([false, false, false, true, true, true, true]);
    expect(thisWeek[3]).toEqual({ date: "2026-12-10", active: false, future: true }); // a day from the future is never marked
  });

  it("on a Sunday all 56 days have passed", () => {
    expect(activityGrid([], "2026-12-13").elapsedDays).toBe(56);
  });
});

describe("weeklyLessonScores (12 weeks, the stored lesson score)", () => {
  it("a learner without finished lessons gets 12 gaps, not zeros", () => {
    const weeks = weeklyLessonScores([], NOW, BKK);
    expect(weeks).toHaveLength(12);
    expect(weeks[0].weekStart).toBe("2026-09-21");
    expect(weeks[11].weekStart).toBe("2026-12-07");
    expect(weeks.every((w) => w.average === null && w.lessons === 0)).toBe(true);
  });

  it("averages the scores of the lessons finished in each local week; in-progress, unscored and old lessons are left out", () => {
    const rows: ProgressLike[] = [
      done(ago(1), 0.8, 30), // Tue 8 Dec
      done(ago(2), 0.6, 29), // Mon 7 Dec
      done(ago(3), 1, 28), // Sun 6 Dec: the week before
      done(ago(2), null, 27), // no graded exercise: no score, not a zero
      { day: 31, status: "in_progress", score: 0.1, completedAt: null },
      done(ago(200), 0.2, 1), // before the 12 weeks
    ];
    const weeks = weeklyLessonScores(rows, NOW, BKK);
    expect(weeks[11]).toEqual({ weekStart: "2026-12-07", average: 0.7, lessons: 2 });
    expect(weeks[10]).toEqual({ weekStart: "2026-11-30", average: 1, lessons: 1 });
    expect(weeks.slice(0, 10).every((w) => w.average === null)).toBe(true);
  });

  it("a week with only unscored lessons stays a gap", () => {
    expect(weeklyLessonScores([done(ago(1), null)], NOW, BKK)[11]).toEqual({ weekStart: "2026-12-07", average: null, lessons: 0 });
  });

  it("buckets by the learner's local date: Sunday 23:30 in New York (after the DST change) is the old week, 00:30 Monday the new one", () => {
    const now = new Date("2026-11-04T17:00:00Z"); // Wed 4 Nov 12:00 EST
    const rows = [done(new Date("2026-11-02T04:30:00Z"), 0.4, 1), done(new Date("2026-11-02T05:30:00Z"), 0.9, 2)];
    const ny = weeklyLessonScores(rows, now, "America/New_York");
    expect(ny[11]).toEqual({ weekStart: "2026-11-02", average: 0.9, lessons: 1 });
    expect(ny[10]).toEqual({ weekStart: "2026-10-26", average: 0.4, lessons: 1 });
    // the same instants are both Monday 2 Nov in Bangkok
    expect(weeklyLessonScores(rows, now, BKK)[11]).toEqual({ weekStart: "2026-11-02", average: 0.65, lessons: 2 });
  });

  it("clamps a stored score outside 0..1 like every other score", () => {
    expect(weeklyLessonScores([done(ago(1), 1.4)], NOW, BKK)[11].average).toBe(1);
  });
});

describe("skillComparison (last 14 days vs the 14 days before)", () => {
  const five = (over: Parameters<typeof attempt>[0], n = 5) => Array.from({ length: n }, () => attempt(over));

  it("all five skills, in course order; fewer than 5 graded items is not enough", () => {
    const rows = skillComparison([], NOW);
    expect(rows.map((r) => r.skill)).toEqual(["pronunciation", "listening", "speaking", "reading", "writing"]);
    expect(rows[0]).toEqual({ skill: "pronunciation", current: { graded: 0, share: null }, previous: { graded: 0, share: null } });
  });

  it("the share is the mean score (partial credit) of graded first tries from lessons and checkpoints", () => {
    const rows = skillComparison(
      [
        ...five({ skill: "listening", score: 1, createdAt: ago(1) }),
        ...five({ skill: "listening", score: 0.5, createdAt: ago(2), source: "checkpoint" }),
        ...five({ skill: "listening", score: 0, createdAt: ago(20) }),
        // never counted: retries, drills, practice, retakes, ungraded answers
        attempt({ skill: "listening", score: 0, attemptNo: 2, createdAt: ago(1) }),
        attempt({ skill: "listening", score: 0, source: "drill", createdAt: ago(1) }),
        attempt({ skill: "listening", score: 0, source: "practice", createdAt: ago(1) }),
        attempt({ skill: "listening", score: 0, source: "checkpoint_retake", createdAt: ago(1) }),
        attempt({ skill: "listening", score: null, createdAt: ago(1) }),
      ],
      NOW,
    );
    const listening = rows.find((r) => r.skill === "listening");
    expect(listening).toEqual({ skill: "listening", current: { graded: 10, share: 0.75 }, previous: { graded: 5, share: 0 } });
  });

  it("4 graded items show no share; the boundary at exactly 14 days belongs to the last 14 days, 28 days to the window before", () => {
    const rows = skillComparison(
      [
        ...five({ skill: "reading", score: 1, createdAt: ago(14) }, 4),
        ...five({ skill: "reading", score: 1, createdAt: ago(28) }, 5),
        attempt({ skill: "reading", score: 1, createdAt: new Date(ago(28).getTime() - 1) }),
        attempt({ skill: "reading", score: 1, createdAt: new Date(NOW.getTime() + 1) }), // a clock ahead of the server
      ],
      NOW,
    );
    expect(rows.find((r) => r.skill === "reading")).toEqual({ skill: "reading", current: { graded: 4, share: null }, previous: { graded: 5, share: 1 } });
  });

  it("ignores skills that are not one of the five (vocabulary)", () => {
    const rows = skillComparison(five({ skill: "vocabulary", createdAt: ago(1) }), NOW);
    expect(rows.every((r) => r.current.graded === 0)).toBe(true);
  });
});

describe("cumulativeWords (12 weeks, by the first card's created_at)", () => {
  const known = new Set(["v-cat", "v-dog", "v-idea", "v-sun"]);
  const isWord = (id: string) => known.has(id);

  it("no cards: total 0", () => {
    const w = cumulativeWords([], isWord, NOW, BKK);
    expect(w.total).toBe(0);
    expect(w.before).toBe(0);
    expect(w.weeks).toHaveLength(12);
    expect(w.weeks.every((x) => x.total === 0)).toBe(true);
  });

  it("counts a word once (its first card), keeps words from before the window in every week, and skips ids not in the bank", () => {
    const cards = [
      { vocabId: "v-cat", createdAt: ago(300) },
      { vocabId: "v-dog", createdAt: ago(8) }, // Tue 1 Dec
      { vocabId: "v-dog", createdAt: ago(1) }, // the second direction of the same word
      { vocabId: "v-idea", createdAt: ago(1) },
      { vocabId: "v-gone", createdAt: ago(1) }, // not in content/: not counted (as on the words card)
    ];
    const w = cumulativeWords(cards, isWord, NOW, BKK);
    expect(w.total).toBe(3);
    expect(w.before).toBe(1);
    expect(w.weeks[0]).toEqual({ weekStart: "2026-09-21", total: 1 });
    expect(w.weeks[10]).toEqual({ weekStart: "2026-11-30", total: 2 });
    expect(w.weeks[11]).toEqual({ weekStart: "2026-12-07", total: 3 });
  });

  it("uses the local date: 00:30 BST on Monday 30 Mar (just after the clocks went forward) is the new week", () => {
    const now = new Date("2026-04-01T11:00:00Z");
    const cards = [{ vocabId: "v-sun", createdAt: new Date("2026-03-29T23:30:00Z") }];
    const london = cumulativeWords(cards, isWord, now, "Europe/London");
    expect(london.weeks[11]).toEqual({ weekStart: "2026-03-30", total: 1 });
    expect(london.weeks[10]).toEqual({ weekStart: "2026-03-23", total: 0 });
  });
});

describe("buildProgressHistory", () => {
  it("puts the four series together in the learner's zone (a bad zone falls back to Bangkok)", () => {
    const h = buildProgressHistory({
      now: NOW,
      timeZone: "Not/AZone",
      activeDates: ["2026-12-08"],
      progress: [done(ago(1), 0.5)],
      attempts: [],
      cards: [{ vocabId: "v-cat", createdAt: ago(1) }],
      isWord: () => true,
    });
    expect(h.activity.activeDays).toBe(1);
    expect(h.activity.today).toBe("2026-12-09");
    expect(h.lessonScores[11]).toEqual({ weekStart: "2026-12-07", average: 0.5, lessons: 1 });
    expect(h.skills).toHaveLength(5);
    expect(h.words.total).toBe(1);
  });
});
