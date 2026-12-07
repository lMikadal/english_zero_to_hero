// Pure state machine of the lesson player (no React, no clock, no ids: those come in through arguments and
// actions). Flat list of steps from the lesson's sections, then an optional retry round (docs/plans/
// m1-lesson-player-decisions.md item 2): every exercise answered wrong that is retryable comes back once.
import { isRetryable, UNGRADED_TYPES, type Grade } from "@/lib/answers/grade";
import { clampDurationMs, type AttemptAnswer } from "@/lib/attempts/contract";
import type { Exercise, ExerciseType, Section } from "@/lib/content/schema";

/** What the state machine reads of an exercise. `E` is the full `Exercise`, or the concealed one of the checkpoint (src/lib/checkpoints/conceal.ts). */
export type StepExercise = { id: string; type: ExerciseType };
type SectionOf<E> = Omit<Section, "exercises"> & { exercises: readonly E[] };

export type Step<E extends StepExercise = Exercise> = {
  exercise: E;
  sectionTitle: { en: string; th: string };
  /** False when no component is registered for the type, or this exercise cannot be played yet (a roleplay without turns): shown as "not supported", skippable, records nothing. */
  supported: boolean;
};
export type PlayItem<E extends StepExercise = Exercise> = {
  step: Step<E>;
  attemptNo: 1 | 2;
  /** Remount key for the exercise component: `${exercise.id}-${attemptNo}`. Also the key of `answers`. */
  key: string;
};
export type AnswerRecord = { answer: AttemptAnswer; grade: Grade };

export type PlayerState<E extends StepExercise = Exercise> = {
  items: PlayItem<E>[];
  index: number;
  phase: "playing" | "complete";
  /** One per play of the lesson. */
  sessionId: string;
  /** Monotonic clock reading (performance.now) when the current exercise was shown. */
  startedAt: number;
  answers: Record<string, AnswerRecord>;
  retryBuilt: boolean;
  /** Exercises already answered in an earlier sitting (checkpoint resume): never shown again, still counted in "ข้อ x / n". */
  skipIds: ReadonlySet<string>;
};

/** Every action names the step it was meant for (`PlayItem.key`); one for any other step is ignored. */
export type PlayerAction =
  | { type: "answer"; key: string; answer: AttemptAnswer; grade: Grade; now: number }
  | { type: "next"; key: string; now: number }
  | { type: "skip"; key: string; now: number }
  /** The answer could not be graded (a contract mismatch): treat the exercise as unsupported so the learner can skip. */
  | { type: "broken"; key: string };

const isUngraded = (type: string) => (UNGRADED_TYPES as readonly string[]).includes(type);
const item = <E extends StepExercise>(step: Step<E>, attemptNo: 1 | 2): PlayItem<E> => ({ step, attemptNo, key: `${step.exercise.id}-${attemptNo}` });

/** `sections` (default: the lesson's own) lets a replay play one skill's sections. */
export function buildSteps<E extends StepExercise = Exercise>(lesson: { sections: readonly SectionOf<E>[] }, isSupported: (exercise: E) => boolean = () => true, sections: readonly SectionOf<E>[] = lesson.sections): Step<E>[] {
  return sections.flatMap((section) =>
    section.exercises.map((exercise) => ({ exercise, sectionTitle: section.title, supported: isSupported(exercise) })),
  );
}

export function createPlayerState<E extends StepExercise = Exercise>(args: {
  /** Anything with sections: a lesson, or a checkpoint. */
  lesson: { sections: readonly SectionOf<E>[] };
  /** Only these sections are played (replay of one skill); default: all of the lesson's. */
  sections?: readonly SectionOf<E>[];
  sessionId: string;
  now: number;
  isSupported?: (exercise: E) => boolean;
  /** Default true. false (the monthly checkpoint, D5): no retry round after a wrong answer; the pass ends after the last exercise. */
  retry?: boolean;
  /** Exercise ids to step over (a resumed checkpoint sitting): the player starts at the first exercise not in the set. */
  skipIds?: ReadonlySet<string>;
}): PlayerState<E> {
  const items = buildSteps(args.lesson, args.isSupported, args.sections).map((s) => item(s, 1));
  const skipIds = args.skipIds ?? new Set<string>();
  const first = items.findIndex((i) => !skipIds.has(i.step.exercise.id));
  return {
    items, index: Math.max(first, 0), phase: first < 0 ? "complete" : "playing", sessionId: args.sessionId, startedAt: args.now, answers: {},
    // a pass with no retry round is the same as "the retry round was already built, and it was empty"
    retryBuilt: args.retry === false, skipIds,
  };
}

export function currentItem<E extends StepExercise>(state: PlayerState<E>): PlayItem<E> {
  return state.items[Math.min(state.index, state.items.length - 1)];
}

export const isAnswered = (state: PlayerState<StepExercise>): boolean => currentItem(state).key in state.answers;

/** True when the exercise records an attempt (supported and not an ungraded type like phoneme_intro). */
export const recordsAttempt = (it: PlayItem<StepExercise>): boolean => it.step.supported && !isUngraded(it.step.exercise.type);

/** The next button is locked until the exercise is answered; ungraded steps are open at once. */
export function canAdvance(state: PlayerState<StepExercise>): boolean {
  if (state.phase !== "playing") return false;
  const it = currentItem(state);
  if (!it.step.supported) return false;
  return isUngraded(it.step.exercise.type) || it.key in state.answers;
}

export const isRetryRound = (state: PlayerState<StepExercise>): boolean => currentItem(state).attemptNo === 2;

/** Milliseconds since the current exercise was shown; never negative, within the contract's range. */
export function elapsedMs(state: PlayerState<StepExercise>, now: number): number {
  return clampDurationMs(now - state.startedAt);
}

/** Mean score of first attempts that have a score (self-rated and free_write have none); null if there is none. */
export function firstAttemptScore(state: PlayerState<StepExercise>): number | null {
  const scores = state.items
    .filter((i) => i.attemptNo === 1)
    .map((i) => state.answers[i.key]?.grade.score)
    .filter((s): s is number => typeof s === "number");
  return scores.length === 0 ? null : scores.reduce((a, b) => a + b, 0) / scores.length;
}

function advance<E extends StepExercise>(state: PlayerState<E>, now: number): PlayerState<E> {
  // the next exercise that was not answered in an earlier sitting (retry items are never in skipIds' first pass)
  let next = state.index + 1;
  while (next < state.items.length && state.items[next].attemptNo === 1 && state.skipIds.has(state.items[next].step.exercise.id)) next++;
  if (next < state.items.length) return { ...state, index: next, startedAt: now };
  if (state.retryBuilt) return { ...state, phase: "complete" };
  // End of the first pass: one retry round, wrong auto-graded exercises only, in lesson order. Built once.
  const retries = state.items
    .filter((i) => i.attemptNo === 1 && i.step.supported && isRetryable(i.step.exercise.type) && state.answers[i.key]?.grade.correct === false)
    .map((i) => item(i.step, 2));
  if (retries.length === 0) return { ...state, retryBuilt: true, phase: "complete" };
  return { ...state, items: [...state.items, ...retries], index: state.items.length, startedAt: now, retryBuilt: true };
}

export function playerReducer<E extends StepExercise = Exercise>(state: PlayerState<E>, action: PlayerAction): PlayerState<E> {
  if (state.phase !== "playing") return state;
  const it = currentItem(state);
  if (action.key !== it.key) return state; // stale closure or double tap
  switch (action.type) {
    case "answer":
      if (!recordsAttempt(it) || it.key in state.answers) return state;
      return { ...state, answers: { ...state.answers, [it.key]: { answer: action.answer, grade: action.grade } } };
    case "next":
      return canAdvance(state) ? advance(state, action.now) : state;
    case "skip":
      return advance(state, action.now); // records nothing; a skipped exercise is not "wrong", so it is not retried
    case "broken": {
      const id = it.step.exercise.id;
      return { ...state, items: state.items.map((i) => (i.step.exercise.id === id ? { ...i, step: { ...i.step, supported: false } } : i)) };
    }
  }
}
