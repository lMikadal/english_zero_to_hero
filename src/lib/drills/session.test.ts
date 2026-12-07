import { describe, expect, it } from "vitest";
import { attempt, review } from "@/lib/progress/test-utils";
import { weaknessTag, type Weakness } from "@/lib/progress/weakness";
import { buildDrillSession, drillGate, findSessionItem, forgottenAsOf, retestRound, unfinishedSession, type DrillData } from "./session";
import { dictationLesson, phonemeDrillFixture, soundLesson } from "./test-fixtures";
import type { PhonemeDrill } from "@/lib/content/schema";
import type { FinishedLesson } from "./pools";

const TZ = "Asia/Bangkok";
const DATE = "2026-06-15"; // midnight in Bangkok = 2026-06-14T17:00:00Z
const BEFORE = new Date("2026-06-14T10:00:00Z");
const TODAY = new Date("2026-06-15T03:00:00Z");
const DICTATION: Weakness = { angle: "exerciseType", key: "dictation" };

function content(lessons: FinishedLesson[], words: Record<string, string> = {}, drills: Record<string, PhonemeDrill> = {}) {
  return {
    lesson: (day: number) => lessons.find((l) => l.day === day)?.lesson ?? null,
    word: (id: string) => words[id] ?? null,
    phonemeDrill: (code: string) => drills[code] ?? null,
  };
}

function data(over: Partial<DrillData> = {}): DrillData {
  return { userId: "local", timeZone: TZ, doneDays: [], attempts: [], reviews: [], ...over };
}

describe("buildDrillSession", () => {
  const lessons = [dictationLesson(1, 10), dictationLesson(2, 10)];
  const done = [{ day: 1, completedAt: BEFORE }, { day: 2, completedAt: BEFORE }];

  it("has no drill for a sound without a drill file", () => {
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

describe("buildDrillSession for a sound (content/drills/phoneme-<code>.json)", () => {
  const TH: Weakness = { angle: "phoneme", key: "phoneme:th" };
  const lessons = [dictationLesson(1, 2), soundLesson(2, "th"), dictationLesson(3, 2)];
  const done = [1, 2, 3].map((day) => ({ day, completedAt: BEFORE }));
  const file = phonemeDrillFixture(16, 8); // the smallest file the validator accepts: 24 items, 16 graded
  const build = (over: Partial<DrillData> = {}, f: PhonemeDrill | null = file, date = DATE, round = 0) =>
    buildDrillSession(data({ doneDays: done, ...over }), content(lessons, {}, f ? { th: f } : {}), TH, date, round);
  const ok = (s: ReturnType<typeof build>) => {
    if (!s.ok) throw new Error(`expected a session, got ${s.reason}`);
    return s;
  };

  it("is 'sound' when the sound has no file (the page keeps saying there is no sound drill yet)", () => {
    expect(build({}, null)).toEqual({ ok: false, reason: "sound" });
    expect(buildDrillSession(data({ doneDays: done }), { lesson: () => null, word: () => null }, TH, DATE, 0)).toEqual({ ok: false, reason: "sound" });
  });

  it("is 'unavailable' (not 'sound') when the file exists but cannot be loaded: the server must not reject queued answers for it", () => {
    expect(buildDrillSession(data({ doneDays: done }), { ...content(lessons), phonemeDrill: () => { throw new Error("broken"); } }, TH, DATE, 0)).toEqual({ ok: false, reason: "unavailable" });
  });

  it("takes the drill and the retest from the file only: 8-12 drill items, 8 graded retest items, never the same item in both", () => {
    const s = ok(build());
    const ids = new Set(file.exercises.map((e) => e.id));
    expect(s.drill.length).toBeGreaterThanOrEqual(8);
    expect(s.drill.length).toBeLessThanOrEqual(12);
    expect(s.retest).toHaveLength(8);
    expect(s.retest.every((i) => i.graded)).toBe(true);
    expect([...s.drill, ...s.retest].every((i) => ids.has(i.id))).toBe(true);
    const drillIds = new Set(s.drill.map((i) => i.id));
    expect(s.retest.some((i) => drillIds.has(i.id))).toBe(false);
  });

  it("each set is easy to hard, and each mixes the difficulties (the pool takes them in turn)", () => {
    const s = ok(build());
    for (const set of [s.drill, s.retest]) {
      const d = set.map((i) => i.difficulty);
      expect(d).toEqual([...d].sort((a, b) => a - b));
      expect(new Set(d).size).toBe(3);
    }
  });

  it("is the same for the same learner, sound and date, and changes with the date", () => {
    expect(build()).toEqual(build());
    const sets = ["2026-06-15", "2026-06-16", "2026-06-17", "2026-06-18"].map((d) => ok(build({}, file, d)).retest.map((i) => i.id).sort().join());
    expect(new Set(sets).size).toBeGreaterThan(1);
  });

  it("a 24-item file guarantees one round a day; a second round needs more items (36 with 28 graded always has one)", () => {
    expect(build({}, file, DATE, 1)).toEqual({ ok: false, reason: "not_enough" });
    const big = phonemeDrillFixture(28, 8);
    for (const date of ["2026-06-15", "2026-06-16", "2026-06-17"]) {
      const r0 = ok(build({}, big, date, 0));
      const r1 = ok(build({}, big, date, 1));
      const first = new Set([...r0.drill, ...r0.retest].map((i) => i.id));
      expect([...r1.drill, ...r1.retest].some((i) => first.has(i.id))).toBe(false);
    }
  });

  it("stores the day of the first finished lesson that teaches the sound, else the latest finished lesson", () => {
    expect(ok(build()).drill.every((i) => i.day === 2)).toBe(true);
    const noIntro = buildDrillSession(data({ doneDays: [done[0], done[2]] }), content(lessons, {}, { th: file }), TH, DATE, 0);
    expect(ok(noIntro).retest.every((i) => i.day === 3)).toBe(true);
  });

  it("is 'not_enough' before any lesson is finished (an answer must belong to a finished day)", () => {
    expect(build({ doneDays: [] })).toEqual({ ok: false, reason: "not_enough" });
  });

  it("puts the items in a pronunciation section titled like the file; repeat_after_me is never in a retest", () => {
    const s = ok(build());
    expect(s.drill[0].section).toEqual({ skill: "pronunciation", title: file.title });
    expect(s.retest.some((i) => i.exercise.type === "repeat_after_me")).toBe(false);
  });
});

describe("retestRound", () => {
  const tag = weaknessTag(DICTATION);
  /** A retest session of `n` stored answers (distinct exercises). */
  const retest = (sessionId: string, at: Date, n: number, t = tag) =>
    Array.from({ length: n }, (_, i) => ({ ...attempt({ source: "retest", sessionId, tags: [t], createdAt: at }), exerciseId: `d001-listen-${String(i + 1).padStart(2, "0")}` }));

  it("counts today's retest sessions of this weakness that reached all 8 answers", () => {
    const attempts = [
      ...retest("a", BEFORE, 8), // yesterday in Bangkok
      ...retest("b", TODAY, 8),
      ...retest("c", TODAY, 3), // left midway (reload, closed tab): resumed, never burns a round
      ...retest("d", TODAY, 8, weaknessTag({ angle: "skill", key: "listening" })),
      { ...attempt({ source: "drill", sessionId: "e", tags: [tag], createdAt: TODAY }), exerciseId: "d001-listen-01" },
    ];
    expect(retestRound(attempts, DICTATION, TZ, DATE)).toBe(1);
    expect(retestRound([], DICTATION, TZ, DATE)).toBe(0);
  });

  it("counts an exercise answered twice in one session once", () => {
    const twice = [...retest("b", TODAY, 7), ...retest("b", TODAY, 1)];
    expect(retestRound(twice, DICTATION, TZ, DATE)).toBe(0);
  });
});

describe("unfinishedSession", () => {
  const lessons = [dictationLesson(1, 10), dictationLesson(2, 10)];
  const done = [{ day: 1, completedAt: BEFORE }, { day: 2, completedAt: BEFORE }];
  const s = buildDrillSession(data({ doneDays: done }), content(lessons), DICTATION, DATE, 0);
  if (!s.ok) throw new Error("expected a session");
  const row = (mode: "drill" | "retest", sessionId: string, exerciseId: string, at = TODAY, score: number | null = 1) =>
    ({ ...attempt({ source: mode, sessionId, tags: [weaknessTag(DICTATION)], createdAt: at, correct: score === 1 }), score, exerciseId });

  it("finds today's session of this set that is not finished, with what it already stored", () => {
    const attempts = [row("retest", "r1", s.retest[0].id), row("retest", "r1", s.retest[3].id, TODAY, 0)];
    expect(unfinishedSession(attempts, DICTATION, "retest", s.retest, TZ, DATE)).toEqual({
      sessionId: "r1", answered: [{ exerciseId: s.retest[0].id, score: 1 }, { exerciseId: s.retest[3].id, score: 0 }],
    });
    expect(unfinishedSession(attempts, DICTATION, "drill", s.drill, TZ, DATE)).toBeNull();
  });

  it("ignores finished sessions, other days and sessions of another set", () => {
    const finished = s.retest.map((it) => row("retest", "r1", it.id));
    const yesterday = [row("retest", "r2", s.retest[0].id, BEFORE)];
    const otherSet = [row("retest", "r3", "d009-listen-01")];
    expect(unfinishedSession([...finished, ...yesterday, ...otherSet], DICTATION, "retest", s.retest, TZ, DATE)).toBeNull();
  });
});

describe("drillGate", () => {
  const tag = weaknessTag(DICTATION);
  const lessonRows = (at: Date, wrong: number, total = 6) =>
    Array.from({ length: total }, (_, i) => ({ ...attempt({ exerciseType: "dictation", skill: "listening", correct: i >= wrong, createdAt: new Date(at.getTime() - i * 60_000) }), exerciseId: `d001-listen-0${i + 1}` }));
  const passed = (sessionId: string, at: Date) =>
    Array.from({ length: 8 }, (_, i) => ({ ...attempt({ source: "retest", sessionId, tags: [tag], createdAt: at }), exerciseId: `d002-listen-0${i + 1}` }));

  it("is open with today's round when the weakness was weak when the day began", () => {
    expect(drillGate(data({ attempts: lessonRows(BEFORE, 4) }), DICTATION, DATE, TODAY)).toEqual({ open: true, round: 0 });
  });

  it("is closed when it is not weak, or became weak only today (the set is built from what happened before today)", () => {
    expect(drillGate(data(), DICTATION, DATE, TODAY)).toEqual({ open: false, reason: "not_weak" });
    expect(drillGate(data({ attempts: lessonRows(TODAY, 4) }), DICTATION, DATE, new Date(TODAY.getTime() + 60_000))).toEqual({ open: false, reason: "not_weak" });
  });

  it("is closed once fixed (two passes on two days), even when the second pass is today", () => {
    const attempts = [...lessonRows(new Date(BEFORE.getTime() - 2 * 86_400_000), 4), ...passed("p1", new Date(BEFORE.getTime() - 86_400_000)), ...passed("p2", TODAY)];
    expect(drillGate(data({ attempts }), DICTATION, DATE, new Date(TODAY.getTime() + 60_000))).toEqual({ open: false, reason: "fixed" });
  });
});

describe("the cutoff in a zone with daylight saving time", () => {
  // New York leaves summer time at 02:00 on 2026-11-01: that day begins at 00:00 EDT = 04:00Z
  const NY = "America/New_York";
  const lessons = [dictationLesson(1, 10), dictationLesson(2, 10)];
  const day1 = { day: 1, completedAt: new Date("2026-10-31T12:00:00Z") };
  it("uses the lessons finished before local midnight only", () => {
    const at = (iso: string) => buildDrillSession(data({ timeZone: NY, doneDays: [day1, { day: 2, completedAt: new Date(iso) }] }), content(lessons), DICTATION, "2026-11-01", 0).ok;
    expect(at("2026-11-01T03:59:00Z")).toBe(true); // 23:59 EDT on Oct 31
    expect(at("2026-11-01T04:01:00Z")).toBe(false); // 00:01 EDT on Nov 1
  });
});

describe("vocab sets with two bank entries for one word", () => {
  it("never puts the same English word twice in a match item or the same spelling twice in a set", () => {
    const vocab = ["v-cat", "v-switch", "v-switch-verb", "v-dog", "v-sun", "v-red", "v-big", "v-hat", "v-cup", "v-pen"];
    const lesson: FinishedLesson = { day: 1, lesson: { vocab, sections: dictationLesson(1, 1).lesson.sections } };
    const words = Object.fromEntries(vocab.map((v) => [v, v === "v-switch-verb" ? "switch" : v.slice(2)]));
    const reviews = vocab.slice(1).flatMap((v) => [1, 2, 3].map((i) => review({ vocabId: v, rating: 1, stateBefore: { state: 2 }, reviewedAt: new Date(BEFORE.getTime() - i * 1000) })));
    const s = buildDrillSession(data({ doneDays: [{ day: 1, completedAt: BEFORE }], reviews }), content([lesson], words), { angle: "vocab", key: "vocab:v-cat" }, DATE, 0);
    if (!s.ok) throw new Error("expected a session");
    for (const set of [s.drill, s.retest]) {
      const spelled = set.flatMap((i) => (i.exercise.type === "spell_word" ? [words[i.exercise.vocabId]] : []));
      expect(new Set(spelled).size).toBe(spelled.length);
      for (const i of set) {
        if (i.exercise.type !== "vocab_match") continue;
        const ws = i.exercise.pairs.map((p) => words[p.vocabId]);
        expect(new Set(ws).size).toBe(ws.length);
      }
    }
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
