import { describe, expect, it } from "vitest";
import { get, readLesson } from "@/lib/answers/test-content";
import type { Grade } from "@/lib/answers/grade";
import type { AttemptAnswer } from "@/lib/attempts/contract";
import type { Exercise, Lesson } from "@/lib/content/schema";
import { replaySections } from "@/lib/practice/replay";
import {
  buildSteps, canAdvance, createPlayerState, currentItem, elapsedMs, firstAttemptScore, playerReducer, type PlayerState,
} from "./player-state";

const SESSION = "11111111-1111-4111-8111-111111111111";
const RIGHT: Grade = { correct: true, score: 1 };
const WRONG: Grade = { correct: false, score: 0 };
const ANSWER: AttemptAnswer = { kind: "choice", selected: 0 };
const SUPPORTED = new Set(["phoneme_intro", "listen_choose", "dictation", "repeat_after_me", "minimal_pair", "shadowing"]);
const isSupported = (e: Pick<Exercise, "type">) => SUPPORTED.has(e.type);

function lessonOf(ids: string[]): Lesson {
  const exercises = ids.map(get) as Exercise[];
  return { ...readLesson(1), sections: [{ skill: "listening", title: { en: "A", th: "ก" }, exercises: exercises.slice(0, 2) }, ...(exercises.length > 2 ? [{ skill: "speaking" as const, title: { en: "B", th: "ข" }, exercises: exercises.slice(2) }] : [])] };
}
const start = (ids: string[], now = 1000) => createPlayerState({ lesson: lessonOf(ids), sessionId: SESSION, now, isSupported });
const answer = (s: PlayerState, grade: Grade, now = 2000) => playerReducer(s, { type: "answer", key: currentItem(s).key, answer: ANSWER, grade, now });
const next = (s: PlayerState, now = 3000) => playerReducer(s, { type: "next", key: currentItem(s).key, now });
const skip = (s: PlayerState, now = 3000) => playerReducer(s, { type: "skip", key: currentItem(s).key, now });

describe("buildSteps", () => {
  it("flattens sections in order and keeps the section title", () => {
    const steps = buildSteps(lessonOf(["d001-pron-01", "d001-pron-02", "d001-listen-01"]));
    expect(steps.map((s) => s.exercise.id)).toEqual(["d001-pron-01", "d001-pron-02", "d001-listen-01"]);
    expect(steps.map((s) => s.sectionTitle.th)).toEqual(["ก", "ก", "ข"]);
  });
});

describe("playerReducer", () => {
  it("starts on the first step with the session id and start time", () => {
    const s = start(["d001-listen-01", "d001-listen-02"], 500);
    expect(s.sessionId).toBe(SESSION);
    expect(s.phase).toBe("playing");
    expect(currentItem(s).step.exercise.id).toBe("d001-listen-01");
    expect(currentItem(s).attemptNo).toBe(1);
    expect(s.startedAt).toBe(500);
  });

  it("locks next until the exercise is answered", () => {
    let s = start(["d001-listen-01", "d001-listen-02"]);
    expect(canAdvance(s)).toBe(false);
    expect(next(s)).toBe(s); // no-op
    s = answer(s, RIGHT);
    expect(canAdvance(s)).toBe(true);
    s = next(s);
    expect(currentItem(s).step.exercise.id).toBe("d001-listen-02");
  });

  it("is open at once for an ungraded step (phoneme_intro)", () => {
    const s = start(["d001-pron-01", "d001-listen-01"]);
    expect(canAdvance(s)).toBe(true);
    expect(currentItem(next(s)).step.exercise.id).toBe("d001-listen-01");
  });

  it("ignores an answer for an ungraded step and a second answer for the same step", () => {
    const intro = start(["d001-pron-01"]);
    expect(answer(intro, RIGHT)).toBe(intro);
    let s = start(["d001-listen-01"]);
    s = answer(s, WRONG);
    expect(answer(s, RIGHT)).toBe(s);
  });

  it("restarts the exercise clock on each step and measures it with a monotonic now", () => {
    let s = start(["d001-listen-01", "d001-listen-02"], 1000);
    expect(elapsedMs(s, 4500)).toBe(3500);
    s = next(answer(s, RIGHT, 4500), 5000);
    expect(s.startedAt).toBe(5000);
    expect(elapsedMs(s, 5200)).toBe(200);
    expect(elapsedMs(s, 100)).toBe(0); // clamped, never negative
  });

  it("with nothing wrong goes straight to completion after the last step", () => {
    let s = start(["d001-listen-01"]);
    s = next(answer(s, RIGHT));
    expect(s.phase).toBe("complete");
  });

  it("builds a retry round with exactly the wrong retryable exercises, in order, once", () => {
    // listen_choose (wrong), dictation (right), minimal_pair (wrong), repeat_after_me (wrong but self-rated)
    let s = start(["d001-listen-01", "d001-listen-02", "d001-pron-02", "d001-pron-03"]);
    s = next(answer(s, WRONG));
    s = next(answer(s, RIGHT));
    s = next(answer(s, WRONG));
    s = next(answer(s, WRONG)); // self-rated "unsure": never retried
    expect(s.phase).toBe("playing");
    expect(currentItem(s).step.exercise.id).toBe("d001-listen-01");
    expect(currentItem(s).attemptNo).toBe(2);
    expect(currentItem(s).key).toBe("d001-listen-01-2");
    s = next(answer(s, RIGHT));
    expect(currentItem(s).step.exercise.id).toBe("d001-pron-02");
    expect(currentItem(s).attemptNo).toBe(2);
    s = next(answer(s, RIGHT));
    expect(s.phase).toBe("complete");
  });

  it("does not loop when a retry is wrong too", () => {
    let s = start(["d001-listen-01"]);
    s = next(answer(s, WRONG));
    expect(currentItem(s).attemptNo).toBe(2);
    s = next(answer(s, WRONG));
    expect(s.phase).toBe("complete");
  });

  it("never retries skipped, ungraded or unsupported steps and records no answer for them", () => {
    let s = createPlayerState({ lesson: readLesson(3), sessionId: SESSION, now: 0, isSupported });
    for (let guard = 0; s.phase === "playing" && guard < 100; guard++) {
      const item = currentItem(s);
      if (!item.step.supported) expect(canAdvance(s)).toBe(false);
      s = item.step.exercise.type === "phoneme_intro" ? next(s) : skip(s, guard);
    }
    expect(s.phase).toBe("complete"); // skipped exercises are not wrong, so there is no retry round
    expect(s.items.every((i) => i.attemptNo === 1)).toBe(true);
    expect(Object.keys(s.answers)).toEqual([]);
  });

  it("ignores an action that names a step other than the current one (double tap, stale closure)", () => {
    let s = start(["d001-listen-01", "d001-listen-02", "d001-listen-02"].slice(0, 2));
    const first = currentItem(s).key;
    s = answer(s, RIGHT);
    const advanced = playerReducer(s, { type: "next", key: first, now: 1 });
    expect(currentItem(advanced).step.exercise.id).toBe("d001-listen-02");
    // the same action again (a double tap) must not move past the second step
    expect(playerReducer(advanced, { type: "next", key: first, now: 2 })).toBe(advanced);
    expect(playerReducer(advanced, { type: "skip", key: first, now: 2 })).toBe(advanced);
    expect(playerReducer(advanced, { type: "answer", key: first, answer: ANSWER, grade: WRONG, now: 2 })).toBe(advanced);
  });

  it("skip during the retry round advances without recording and does not add another round", () => {
    let s = start(["d001-listen-01", "d001-listen-02"]);
    s = next(answer(s, WRONG));
    s = next(answer(s, WRONG));
    expect(currentItem(s).attemptNo).toBe(2);
    s = skip(s);
    expect(currentItem(s).attemptNo).toBe(2);
    expect(currentItem(s).step.exercise.id).toBe("d001-listen-02");
    s = skip(s);
    expect(s.phase).toBe("complete");
    expect(Object.keys(s.answers)).toEqual(["d001-listen-01-1", "d001-listen-02-1"]);
  });

  it("a step marked broken (grading error) behaves as unsupported: skippable, nothing recorded, never retried", () => {
    let s = start(["d001-listen-01"]);
    s = playerReducer(s, { type: "broken", key: currentItem(s).key });
    expect(currentItem(s).step.supported).toBe(false);
    expect(canAdvance(s)).toBe(false);
    expect(answer(s, WRONG)).toBe(s);
    s = skip(s);
    expect(s.phase).toBe("complete");
  });

  it("marks types missing from the registry as unsupported", () => {
    const s = createPlayerState({ lesson: readLesson(3), sessionId: SESSION, now: 0, isSupported });
    const types = s.items.filter((i) => !i.step.supported).map((i) => i.step.exercise.type);
    expect(types.length).toBeGreaterThan(0);
    expect(types.every((type) => !isSupported({ type }))).toBe(true);
  });

  it("asks about the exercise, not only its type: one roleplay with scripted turns is supported, one without is not", () => {
    const bi = { en: "x", th: "ก" };
    const bare = { id: "d001-speak-08", type: "roleplay", instruction: { th: "ก" }, scenario: bi, aiRole: "x", goals: [bi] } as Exercise;
    const turn = { partner: { en: "Hi!" }, sample: { en: "Hello!", th: "สวัสดี" } };
    const scripted = { ...bare, id: "d001-speak-09", turns: [turn, turn, turn] } as Exercise;
    const steps = buildSteps({ sections: [{ skill: "speaking", title: bi, exercises: [bare, scripted] }] }, (e) => e.type === "roleplay" && e.turns !== undefined);
    expect(steps.map((x) => x.supported)).toEqual([false, true]);
  });

  it("firstAttemptScore averages only first-try scores and ignores null scores", () => {
    let s = start(["d001-listen-01", "d001-listen-02", "d001-pron-03"]);
    s = next(answer(s, { correct: true, score: 1 }));
    s = next(answer(s, { correct: false, score: 0.5 }));
    s = next(answer(s, { correct: true, score: null }));
    expect(firstAttemptScore(s)).toBe(0.75);
    // the retry of the second one does not change the first-attempt score
    s = next(answer(s, RIGHT));
    expect(firstAttemptScore(s)).toBe(0.75);
  });

  it("firstAttemptScore is null when nothing was scored", () => {
    expect(firstAttemptScore(start(["d001-pron-01"]))).toBeNull();
  });
});

describe("createPlayerState with sections (replay)", () => {
  it("plays only the sections it is given, in order", () => {
    const lesson = readLesson(1);
    const sections = replaySections(lesson, "listening");
    const s = createPlayerState({ lesson, sections, sessionId: SESSION, now: 0, isSupported });
    expect(s.items.map((i) => i.step.exercise.id)).toEqual(sections.flatMap((x) => x.exercises.map((e) => e.id)));
    expect(s.items).toHaveLength(2);
  });

  it("plays the whole lesson when no sections are given", () => {
    const lesson = readLesson(1);
    const s = createPlayerState({ lesson, sessionId: SESSION, now: 0, isSupported });
    expect(s.items).toHaveLength(lesson.sections.flatMap((x) => x.exercises).length);
  });

  it("still builds the retry round for a section replay", () => {
    const lesson = readLesson(1);
    let s = createPlayerState({ lesson, sections: replaySections(lesson, "listening"), sessionId: SESSION, now: 0, isSupported });
    s = next(answer(s, WRONG));
    s = next(answer(s, RIGHT));
    expect(currentItem(s).attemptNo).toBe(2);
    expect(s.items.filter((i) => i.attemptNo === 2)).toHaveLength(1);
  });
});

describe("createPlayerState for a checkpoint (retry: false, skipIds)", () => {
  const ids = ["d001-listen-01", "d001-listen-02", "d001-pron-02", "d001-pron-02b"];
  const exercises = ids.map((id) => ({ ...(get(id.replace("b", "")) as Exercise), id })) as Exercise[];
  const sections = [{ skill: "listening" as const, title: { en: "A", th: "ก" }, exercises: exercises.slice(0, 2) }, { skill: "pronunciation" as const, title: { en: "B", th: "ข" }, exercises: exercises.slice(2) }];
  const make = (extra: { retry?: boolean; skipIds?: ReadonlySet<string> }) =>
    createPlayerState({ lesson: { sections }, sessionId: SESSION, now: 1000, isSupported, ...extra });

  it("with retry: false a wrong answer never builds a retry round: the pass ends after the last exercise", () => {
    let s = make({ retry: false });
    const total = s.items.length;
    for (let i = 0; i < total; i++) s = next(answer(s, WRONG));
    expect(s.phase).toBe("complete");
    expect(s.items).toHaveLength(total);
    expect(s.items.every((i) => i.attemptNo === 1)).toBe(true);
  });

  it("by default (a lesson) the retry round is still built", () => {
    let s = make({});
    const total = s.items.length;
    for (let i = 0; i < total; i++) s = next(answer(s, WRONG));
    expect(s.items.length).toBeGreaterThan(total);
  });

  it("skipIds: starts at the first exercise that is not skipped and keeps the whole list for the counter", () => {
    const s = make({ retry: false, skipIds: new Set([ids[0], ids[1]]) });
    expect(s.items.map((i) => i.step.exercise.id)).toEqual(ids);
    expect(currentItem(s).step.exercise.id).toBe(ids[2]);
    expect(s.index).toBe(2);
    expect(s.sessionId).toBe(SESSION);
  });

  it("skipIds: next steps over a skipped exercise in the middle", () => {
    let s = make({ retry: false, skipIds: new Set([ids[1], ids[2]]) });
    expect(currentItem(s).step.exercise.id).toBe(ids[0]);
    s = next(answer(s, RIGHT));
    expect(currentItem(s).step.exercise.id).toBe(ids[3]);
    expect(s.index).toBe(3);
  });

  it("skipIds: when every exercise is already answered the pass is complete at once", () => {
    const s = make({ retry: false, skipIds: new Set(ids) });
    expect(s.phase).toBe("complete");
  });

  it("skipIds: a skipped last exercise ends the pass when the one before it is done", () => {
    let s = make({ retry: false, skipIds: new Set([ids[3]]) });
    for (let i = 0; i < 3; i++) s = next(answer(s, RIGHT));
    expect(s.phase).toBe("complete");
  });
});
