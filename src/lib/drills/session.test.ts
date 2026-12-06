import { describe, expect, it } from "vitest";
import { attempt, review } from "@/lib/progress/test-utils";
import { weaknessTag, type Weakness } from "@/lib/progress/weakness";
import { buildDrillSession, findSessionItem, forgottenAsOf, retestRound, type DrillData } from "./session";
import { dictationLesson } from "./test-fixtures";
import type { FinishedLesson } from "./pools";

const TZ = "Asia/Bangkok";
const DATE = "2026-06-15"; // midnight in Bangkok = 2026-06-14T17:00:00Z
const BEFORE = new Date("2026-06-14T10:00:00Z");
const TODAY = new Date("2026-06-15T03:00:00Z");
const DICTATION: Weakness = { angle: "exerciseType", key: "dictation" };

function content(lessons: FinishedLesson[], words: Record<string, string> = {}) {
  return {
    lesson: (day: number) => lessons.find((l) => l.day === day)?.lesson ?? null,
    word: (id: string) => words[id] ?? null,
  };
}

function data(over: Partial<DrillData> = {}): DrillData {
  return { userId: "local", timeZone: TZ, doneDays: [], attempts: [], reviews: [], ...over };
}

describe("buildDrillSession", () => {
  const lessons = [dictationLesson(1, 10), dictationLesson(2, 10)];
  const done = [{ day: 1, completedAt: BEFORE }, { day: 2, completedAt: BEFORE }];

  it("has no drill for a sound yet", () => {
    expect(buildDrillSession(data({ doneDays: done }), content(lessons), { angle: "phoneme", key: "phoneme:ae" }, DATE, 0)).toEqual({ ok: false, reason: "sound" });
  });

  it("builds a drill and a retest from the finished lessons", () => {
    const s = buildDrillSession(data({ doneDays: done }), content(lessons), DICTATION, DATE, 0);
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    expect(s.drill.length).toBe(12);
    expect(s.retest.length).toBe(8);
  });

  it("says not enough when the finished lessons cannot fill a drill and a retest", () => {
    expect(buildDrillSession(data({ doneDays: [done[0]] }), content(lessons), DICTATION, DATE, 0)).toEqual({ ok: false, reason: "not_enough" });
  });

  it("only uses what happened before the day began, so the set stays the same all day", () => {
    const base = buildDrillSession(data({ doneDays: done }), content(lessons), DICTATION, DATE, 0);
    const later = buildDrillSession(
      data({
        doneDays: [...done, { day: 3, completedAt: TODAY }],
        attempts: [{ ...attempt({ createdAt: TODAY, correct: false, exerciseType: "dictation" }), exerciseId: "d002-listen-05" }],
      }),
      content([...lessons, dictationLesson(3, 10)]),
      DICTATION,
      DATE,
      0,
    );
    expect(later).toEqual(base);
  });

  it("depends on the date (a new day gives a new order)", () => {
    const days = ["2026-06-15", "2026-06-16", "2026-06-17", "2026-06-18"].map((d) => {
      const s = buildDrillSession(data({ doneDays: done }), content(lessons), DICTATION, d, 0);
      return s.ok ? s.drill.map((i) => i.id).join() : "";
    });
    expect(new Set(days).size).toBeGreaterThan(1);
  });

  it("builds a vocab drill from the weak word and the learner's other weak and forgotten words", () => {
    const vocab = ["v-cat", "v-dog", "v-sun", "v-red", "v-big", "v-hat", "v-cup", "v-pen"];
    const lesson: FinishedLesson = { day: 1, lesson: { vocab, sections: dictationLesson(1, 1).lesson.sections } };
    const words = Object.fromEntries(vocab.map((v) => [v, v.slice(2)]));
    // v-dog..v-pen forgotten 3 times each (Again on a card in Review)
    const reviews = vocab.slice(1).flatMap((v) => [1, 2, 3].map((i) => review({ vocabId: v, rating: 1, stateBefore: { state: 2 }, reviewedAt: new Date(BEFORE.getTime() - i * 1000) })));
    const s = buildDrillSession(data({ doneDays: [done[0]], reviews }), content([lesson], words), { angle: "vocab", key: "vocab:v-cat" }, DATE, 0);
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    const all = [...s.drill, ...s.retest];
    expect(all.some((i) => i.id === "g.spell.v-cat" || i.id === "g.use.v-cat")).toBe(true);
    expect(s.retest.every((i) => i.graded)).toBe(true);
    expect(s.retest.some((i) => JSON.stringify(i.exercise).includes("v-cat"))).toBe(true);
  });

  it("has no vocab drill for a word alone (nothing to fill a session honestly)", () => {
    const lesson: FinishedLesson = { day: 1, lesson: { vocab: ["v-cat"], sections: dictationLesson(1, 1).lesson.sections } };
    expect(buildDrillSession(data({ doneDays: [done[0]] }), content([lesson], { "v-cat": "cat" }), { angle: "vocab", key: "vocab:v-cat" }, DATE, 0)).toEqual({ ok: false, reason: "not_enough" });
  });

  it("finds an item of the session by mode, and nothing else", () => {
    const s = buildDrillSession(data({ doneDays: done }), content(lessons), DICTATION, DATE, 0);
    if (!s.ok) throw new Error("expected a session");
    expect(findSessionItem(s, "drill", s.drill[0].id)?.id).toBe(s.drill[0].id);
    expect(findSessionItem(s, "retest", s.drill[0].id)).toBeNull();
    expect(findSessionItem(s, "retest", s.retest[0].id)?.id).toBe(s.retest[0].id);
    expect(findSessionItem(s, "drill", "d009-listen-01")).toBeNull();
  });
});

describe("retestRound", () => {
  const tag = weaknessTag(DICTATION);
  const retest = (sessionId: string, at: Date, t = tag) => attempt({ source: "retest", sessionId, tags: [t], createdAt: at });

  it("counts today's retest sessions of this weakness only", () => {
    const attempts = [
      retest("a", BEFORE), // yesterday in Bangkok
      retest("b", TODAY),
      retest("b", TODAY),
      retest("c", TODAY),
      retest("d", TODAY, weaknessTag({ angle: "skill", key: "listening" })),
      attempt({ source: "drill", sessionId: "e", tags: [tag], createdAt: TODAY }),
    ];
    expect(retestRound(attempts, DICTATION, TZ, DATE)).toBe(2);
    expect(retestRound([], DICTATION, TZ, DATE)).toBe(0);
  });
});

describe("forgottenAsOf", () => {
  it("counts lapses (Again on a card in Review) before the cutoff, at least 3, worst first", () => {
    const lapse = (vocabId: string, at: Date, direction: "en_th" | "th_en" = "en_th") => review({ vocabId, direction, rating: 1, stateBefore: { state: 2 }, reviewedAt: at });
    const t = (s: number) => new Date(BEFORE.getTime() - s * 1000);
    const reviews = [
      ...[1, 2, 3, 4].map((s) => lapse("v-dog", t(s))),
      ...[1, 2, 3].map((s) => lapse("v-cat", t(s))),
      lapse("v-sun", t(1)), lapse("v-sun", t(2)), lapse("v-sun", t(3), "th_en"), // 2 + 1 on different cards: max 2
      review({ vocabId: "v-red", rating: 1, stateBefore: { state: 3 }, reviewedAt: t(1) }), // relearning: not a lapse
      ...[1, 2, 3].map(() => lapse("v-hat", TODAY)), // after the cutoff
    ];
    expect(forgottenAsOf(reviews, new Date("2026-06-14T17:00:00Z"))).toEqual(["v-dog", "v-cat"]);
  });
});
