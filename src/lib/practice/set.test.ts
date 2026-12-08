// The "เลือกฝึกเอง" set: up to 10 exercises of one skill from the finished lessons (docs/plans/replay-plan.md, section 9).
import { describe, expect, it } from "vitest";
import { readLesson } from "@/lib/answers/test-content";
import type { Exercise, Lesson } from "@/lib/content/schema";
import {
  PRACTICE_SET_MIN, PRACTICE_SET_PER_LESSON, PRACTICE_SET_SIZE, buildPracticeSet, lessonsFinishedBefore, parseSetN, practiceSetHref,
  setCandidateCounts, setCandidates, setSections, type SetLesson,
} from "./set";

/** A lesson with `count` listening dictations (ids dNNN-listen-01..) and one reading passage. */
function fake(day: number, count: number): SetLesson {
  const d = String(day).padStart(3, "0");
  const base = readLesson(1).sections.flatMap((s) => s.exercises).find((e) => e.type === "dictation")!;
  const read = readLesson(1).sections.flatMap((s) => s.exercises).find((e) => e.type === "read_passage")!;
  const listen = Array.from({ length: count }, (_, i) => ({ ...base, id: `d${d}-listen-${String(i + 1).padStart(2, "0")}` }) as Exercise);
  return {
    day,
    lesson: {
      sections: [
        { skill: "listening", title: { en: "Listen", th: `ฟัง ${day}` }, exercises: listen.length ? listen : [{ ...read, id: `d${d}-read-09` } as Exercise] },
        { skill: "reading", title: { en: "Read", th: "อ่าน" }, exercises: [{ ...read, id: `d${d}-read-01` } as Exercise] },
      ],
    },
  };
}
const days = (...counts: number[]) => counts.map((c, i) => fake(i + 1, c));
const ids = (items: { exercise: { id: string } }[]) => items.map((i) => i.exercise.id);
const perDay = (items: { day: number }[]) => items.reduce((m, i) => m.set(i.day, (m.get(i.day) ?? 0) + 1), new Map<number, number>());

describe("setCandidates", () => {
  it("takes the exercises of the skill's sections that record an answer, leaving out info cards and long tasks", () => {
    const real = [1, 2, 3].map((day) => ({ day, lesson: readLesson(day) }));
    const pron = ids(setCandidates(real, "pronunciation"));
    expect(pron.some((id) => id.endsWith("pron-01"))).toBe(false); // phoneme_intro: nothing to answer
    expect(pron).toEqual(expect.arrayContaining(["d001-pron-02", "d001-pron-03", "d002-pron-02"]));
    expect(ids(setCandidates(real, "reading"))).toEqual(["d001-read-01", "d002-read-01", "d003-read-01"]);
    for (const it of setCandidates(real, "writing")) expect(it.section.skill).toBe("writing");
  });
  it("counts the candidates of every skill", () => {
    const counts = setCandidateCounts([1, 2, 3].map((day) => ({ day, lesson: readLesson(day) })));
    expect(counts.reading).toBe(3);
    expect(Object.keys(counts).sort()).toEqual(["listening", "pronunciation", "reading", "speaking", "writing"]);
  });
});

describe("buildPracticeSet", () => {
  it("is deterministic for (lessons, skill, date, n)", () => {
    const l = days(4, 4, 4, 4, 4);
    expect(ids(buildPracticeSet(l, "listening", "2026-12-08", 1))).toEqual(ids(buildPracticeSet(l, "listening", "2026-12-08", 1)));
    expect(ids(buildPracticeSet([...l].reverse(), "listening", "2026-12-08", 1)).sort()).toEqual(ids(buildPracticeSet(l, "listening", "2026-12-08", 1)).sort());
  });

  it("holds at most PRACTICE_SET_SIZE items, each once", () => {
    const set = buildPracticeSet(days(8, 8, 8), "listening", "2026-12-08", 1);
    expect(set).toHaveLength(PRACTICE_SET_SIZE);
    expect(new Set(ids(set)).size).toBe(PRACTICE_SET_SIZE);
  });

  it("uses what there is when the pool is smaller than a set", () => {
    expect(buildPracticeSet(days(2, 2), "listening", "2026-12-08", 1)).toHaveLength(4);
    expect(buildPracticeSet([], "listening", "2026-12-08", 1)).toEqual([]);
  });

  it(`spreads over days: at most ${PRACTICE_SET_PER_LESSON} from one lesson while other lessons still have candidates`, () => {
    for (const date of ["2026-12-08", "2026-12-09", "2027-01-01"]) {
      const set = buildPracticeSet(days(9, 9, 9, 9), "listening", date, 1);
      expect(set).toHaveLength(10);
      for (const c of perDay(set).values()) expect(c).toBeLessThanOrEqual(PRACTICE_SET_PER_LESSON);
    }
    // one big lesson and two small ones: the small ones give all they have, the big one fills the rest
    const lopsided = buildPracticeSet(days(20, 2, 2), "listening", "2026-12-08", 1);
    expect(lopsided).toHaveLength(10);
    expect(perDay(lopsided).get(2)).toBe(2);
    expect(perDay(lopsided).get(3)).toBe(2);
  });

  it("mixes the days in the order shown (not one lesson after another)", () => {
    const set = buildPracticeSet(days(5, 5, 5, 5, 5), "listening", "2026-12-08", 1);
    const order = set.map((i) => i.day);
    const runs = order.filter((d, i) => i > 0 && d === order[i - 1]).length;
    expect(runs).toBeLessThan(5);
  });

  it("gives another set for another n when the pool allows, and another set for another date", () => {
    const l = days(5, 5, 5, 5, 5, 5);
    const one = ids(buildPracticeSet(l, "listening", "2026-12-08", 1));
    const two = ids(buildPracticeSet(l, "listening", "2026-12-08", 2));
    const three = ids(buildPracticeSet(l, "listening", "2026-12-08", 3));
    expect(two.filter((id) => one.includes(id))).toEqual([]); // 30 candidates: set 2 is all new
    expect(three.filter((id) => one.includes(id) || two.includes(id))).toEqual([]);
    expect(ids(buildPracticeSet(l, "listening", "2026-12-09", 1)).sort()).not.toEqual([...one].sort());
  });

  it("still answers for a large n (the pool repeats once it is used up)", () => {
    const set = buildPracticeSet(days(3, 3, 3, 3), "listening", "2026-12-08", 99);
    expect(set).toHaveLength(10);
  });

  it("only uses the skill asked for", () => {
    const set = buildPracticeSet(days(5, 5, 5), "reading", "2026-12-08", 1);
    expect(ids(set).sort()).toEqual(["d001-read-01", "d002-read-01", "d003-read-01"]);
  });
});

describe("lessonsFinishedBefore", () => {
  const at = (iso: string) => new Date(iso);
  const cutoff = at("2026-12-07T17:00:00Z"); // 2026-12-08 00:00 in Bangkok
  const lesson = (day: number) => ({ day }) as unknown as Lesson;

  it("keeps the done days completed before the cutoff, in day order, with their lesson", () => {
    const done = [
      { day: 3, completedAt: at("2026-12-07T18:00:00Z") }, // finished today: not yet
      { day: 1, completedAt: at("2026-12-05T10:00:00Z") },
      { day: 2, completedAt: at("2026-12-07T16:59:59Z") },
    ];
    expect(lessonsFinishedBefore(done, cutoff, lesson).map((l) => l.day)).toEqual([1, 2]);
  });
  it("leaves out a day whose lesson file is missing or broken", () => {
    const done = [1, 2, 3].map((day) => ({ day, completedAt: at("2026-12-01T00:00:00Z") }));
    const read = (day: number) => {
      if (day === 2) throw new Error("bad file");
      return day === 3 ? null : lesson(day);
    };
    expect(lessonsFinishedBefore(done, cutoff, read).map((l) => l.day)).toEqual([1]);
  });
});

describe("setSections", () => {
  it("one section per item, with the item's own section title and skill, in set order", () => {
    const set = buildPracticeSet(days(3, 3), "listening", "2026-12-08", 1);
    const sections = setSections(set);
    expect(sections.map((s) => s.exercises.map((e) => e.id))).toEqual(set.map((i) => [i.exercise.id]));
    expect(sections[0].title).toEqual(set[0].section.title);
    expect(sections.every((s) => s.skill === "listening")).toBe(true);
  });
});

describe("parseSetN and practiceSetHref", () => {
  it("n: absent = 1; 1..99 written plainly; anything else is invalid", () => {
    expect(parseSetN(undefined)).toBe(1);
    expect(parseSetN("1")).toBe(1);
    expect(parseSetN("12")).toBe(12);
    expect(parseSetN("99")).toBe(99);
    for (const bad of ["0", "01", "100", "-1", "1.5", "", "x", ["1", "2"]]) expect(parseSetN(bad)).toBe("invalid");
  });
  it("links the set page of a skill and n", () => {
    expect(practiceSetHref("listening", 1)).toBe("/practice/set?skill=listening&n=1");
    expect(practiceSetHref("writing", 3)).toBe("/practice/set?skill=writing&n=3");
  });
  it("the minimum is small enough for three lessons of reading", () => {
    expect(PRACTICE_SET_MIN).toBe(3);
  });
});
