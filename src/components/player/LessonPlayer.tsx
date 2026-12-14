"use client";
import type { ReactNode } from "react";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { Card } from "@/components/exercises/ui/Card";
import { buttonClass } from "@/components/ui/button-styles";
import { correctAnswerText, gradeExercise, isRetryable, type Grade } from "@/lib/answers/grade";
import {
  newId, type AttemptAnswer, type AttemptInput, type CompleteLessonRequest, type CompletePracticeRequest, type ReplaySkill,
} from "@/lib/attempts/contract";
import type { ExerciseType, Lesson, Section } from "@/lib/content/schema";
import type { SyncSink } from "@/lib/offline/sink";
import { REPLAY_SKILL_LABEL_TH, replaySections } from "@/lib/practice/replay";
import { canPlay, renderExercise } from "@/components/exercises/registry";
import { AiContext, liveAi } from "@/components/exercises/ui/ai-context";
import type { VocabLookup } from "@/components/exercises/types";
import { CompletionScreen, type Completion } from "./CompletionScreen";
import { LEAVE_LESSON, LEAVE_SET } from "./leave";
import { PlayerFrame, type BarTone } from "./PlayerFrame";
import { PracticeCompletionScreen, type PracticeCompletion } from "./PracticeCompletionScreen";
import {
  createPlayerState, currentItem, elapsedMs, canAdvance, firstAttemptScore, isRetryRound, playerReducer, recordsAttempt,
} from "./player-state";

/** lesson = first time through the day; practice = replay of a finished day (docs/plans/replay-plan.md). */
export type PlayerMode = "lesson" | "practice";

/** The one place that turns the mode into the `source` every attempt carries. */
export const attemptSourceFor = (mode: PlayerMode): AttemptInput["source"] => (mode === "practice" ? "practice" : "lesson");

/** A practice set (เลือกฝึกเอง): exercises of one skill from several finished days, as one section per exercise (src/lib/practice/set.ts). */
export type PracticeSetPlay = { skill: ReplaySkill; date: string; n: number; sections: Section[] };

type PlayTarget =
  | {
      lesson: Lesson;
      set?: undefined;
      /**
       * Read once, when the player mounts, and never again: after the first completion the day page re-renders (router.refresh)
       * with the day now done, and the first-time completion screen must stay. So never put the mode in a React `key`.
       */
      mode?: PlayerMode;
      /** Practice only: the one skill whose sections are played (null/absent = the whole lesson). Remembered at mount like `mode`. */
      skill?: ReplaySkill | null;
    }
  /** A practice set: always practice mode, completed with `{ kind: "set" }`. Remembered at mount like `mode`. */
  | { set: PracticeSetPlay; lesson?: undefined; mode?: undefined; skill?: undefined };

export type LessonPlayerProps = PlayTarget & {
  /** Practice only: the learner chose "เล่นอีกครั้ง"; the parent remounts the player for a fresh session. */
  onReplay?(): void;
  vocab: VocabLookup;
  sink: SyncSink;
  /** Monotonic clock in ms; tests pass a fake. */
  clock?: () => number;
  /** Called once when the server has answered `done` (the day page uses it to refresh cached pages). */
  onDone?(): void;
  /**
   * The server's writingFeedbackAvailable() (docs/plans/ai-plan.md D5), passed down by the page as a boolean. True = the
   * writing exercises offer "ให้ AI ตรวจ" after their answer is saved. Default false: no button, nothing else changes.
   */
  aiWriting?: boolean;
  /**
   * The server's conversationAvailable() (docs/plans/ai-plan.md D3, D5, PR 8), passed the same way. True = a roleplay offers
   * "คุยต่อกับ AI" after its answer is saved. Default false: nothing else changes.
   */
  aiConversation?: boolean;
};

export function LessonPlayer({ lesson, set: setProp, mode: modeProp = "lesson", skill: skillProp = null, vocab, sink, clock = () => performance.now(), onDone, onReplay, aiWriting = false, aiConversation = false }: LessonPlayerProps) {
  const [set] = useState(setProp ?? null);
  const [mode] = useState<PlayerMode>(set ? "practice" : modeProp);
  const [skill] = useState(set ? set.skill : mode === "practice" ? skillProp : null);
  const [state, dispatch] = useReducer(playerReducer, undefined, () =>
    createPlayerState({
      lesson: set ? { sections: set.sections } : lesson!,
      sections: set ? set.sections : mode === "practice" ? replaySections(lesson!, skill) : undefined,
      sessionId: newId(), now: clock(), isSupported: canPlay,
    }),
  );
  const day = lesson?.day ?? 0; // a set has no day (only ever read when `set` is null)
  const [completion, setCompletion] = useState<Completion | null>(null);
  const [practiceCompletion, setPracticeCompletion] = useState<PracticeCompletion | null>(null);
  const [answered] = useState(() => new Set<string>()); // step keys already sent: one attempt per presentation
  const [ai] = useState(() => liveAi({ writing: aiWriting, conversation: aiConversation })); // never through the sink (plan 1 item 4)
  const completing = useRef(false);
  const request = useRef<CompleteLessonRequest | null>(null); // the same request every time, so asking again is idempotent
  const practiceRequest = useRef<CompletePracticeRequest | null>(null);
  const doneNotified = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const shownKey = useRef<string | null>(null);
  const nextButton = useRef<HTMLButtonElement>(null);

  const { sessionId } = state;
  const complete = useCallback(() => {
    if (mode === "practice") {
      setPracticeCompletion(null);
      practiceRequest.current ??= set
        ? { kind: "set", skill: set.skill, date: set.date, n: set.n, sessionId, completedAt: new Date().toISOString() }
        : { kind: "replay", day, skill, sessionId, completedAt: new Date().toISOString() };
      const fail = () => setPracticeCompletion({ status: "error" });
      try {
        sink.completePractice(practiceRequest.current).then(setPracticeCompletion, fail);
      } catch {
        fail();
      }
      return;
    }
    setCompletion(null);
    request.current ??= { day, sessionId, completedAt: new Date().toISOString() };
    const fail = () => setCompletion({ status: "error" });
    try {
      sink.completeLesson(request.current).then(setCompletion, fail);
    } catch {
      fail();
    }
  }, [sink, day, sessionId, mode, skill, set]);

  useEffect(() => {
    if (state.phase !== "complete" || completing.current) return;
    completing.current = true;
    complete();
  }, [state.phase, complete]);

  // `queued` means the first answer took too long or the network was down; the sink keeps sending and the later
  // success cannot reach this promise. When nothing is pending any more, ask again (the server is idempotent and
  // returns the stored result) so the screen can move on to `done`. The queue may already be empty when this starts
  // listening, so it checks once at once. Once an answer other than `queued` arrives it never asks again, whatever
  // order the sink's notifications and the promise callbacks run in.
  const queued = (mode === "practice" ? practiceCompletion : completion)?.status === "queued";
  useEffect(() => {
    if (!queued) return;
    let asking = false;
    let settled = false;
    const askAgain = () => {
      if (asking || settled || sink.pendingCount() > 0) return;
      const practice = practiceRequest.current;
      const lesson = request.current;
      if (mode === "practice" ? !practice : !lesson) return;
      asking = true; // before the call: a sink may notify synchronously from inside it
      const answer =
        mode === "practice" && practice
          ? sink.completePractice(practice).then((r) => {
              if (r.status !== "queued" && !settled) { settled = true; setPracticeCompletion(r); }
            })
          : lesson
            ? sink.completeLesson(lesson).then((r) => {
                if (r.status !== "queued" && !settled) { settled = true; setCompletion(r); }
              })
            : Promise.resolve();
      answer.catch(() => undefined).finally(() => { asking = false; });
    };
    const unsubscribe = sink.subscribe(askAgain);
    askAgain();
    return () => {
      settled = true;
      unsubscribe();
    };
  }, [queued, sink, mode]);

  const done = (mode === "practice" ? practiceCompletion : completion)?.status === "done";
  useEffect(() => {
    if (!done || doneNotified.current) return;
    doneNotified.current = true;
    onDone?.();
  }, [done, onDone]);

  const stepKey = state.phase === "playing" ? currentItem(state).key : null;
  useEffect(() => {
    // New step: show it from the top and announce it. Not on the first render (do not steal focus on load).
    if (stepKey === null) return;
    if (shownKey.current !== null && shownKey.current !== stepKey) {
      window.scrollTo(0, 0);
      heading.current?.focus();
    }
    shownKey.current = stepKey;
  }, [stepKey]);

  const hasRecord = stepKey !== null && stepKey in state.answers;
  useEffect(() => {
    // The button that was just pressed (ตรวจคำตอบ, or a rating) is gone or disabled once the answer is recorded: move
    // focus on to ถัดไป on purpose so it does not fall back to <body> (keyboard and screen-reader users keep their place).
    if (hasRecord) nextButton.current?.focus();
  }, [hasRecord, stepKey]);

  if (state.phase === "complete") {
    if (set) {
      return (
        <PracticeCompletionScreen
          set={{ skill: set.skill, n: set.n }} result={practiceCompletion} localScore={firstAttemptScore(state)} onRetry={complete}
        />
      );
    }
    if (mode === "practice") {
      return (
        <PracticeCompletionScreen
          day={day} skill={skill} result={practiceCompletion} localScore={firstAttemptScore(state)}
          selfRated={Object.values(state.answers).some((r) => r.answer.kind === "self" || r.answer.kind === "roleplay")} onRetry={complete} onReplay={onReplay}
        />
      );
    }
    // the lesson's own words in lesson order; a word the lookup lacks is left out
    const newWords = (lesson?.vocab ?? []).flatMap((id) => (vocab[id] ? [{ id, word: vocab[id].word, th: vocab[id].th }] : []));
    return <CompletionScreen day={day} result={completion} localScore={firstAttemptScore(state)} onRetry={complete} newWords={newWords} />;
  }

  const item = currentItem(state);
  const { exercise } = item.step;
  const record = state.answers[item.key];
  const graded = recordsAttempt(item);

  const onAnswer = (answer: AttemptAnswer) => {
    if (!graded || record || answered.has(item.key)) return; // one attempt per exercise per round
    const grade = gradeExercise(exercise, answer, (id) => vocab[id]);
    if ("error" in grade) {
      // a component produced an answer the contract rejects: never strand the learner on it
      console.error(`Cannot grade ${exercise.id}: ${grade.error}`);
      dispatch({ type: "broken", key: item.key });
      return;
    }
    answered.add(item.key);
    const now = clock();
    sink.sendAttempt({
      id: newId(),
      exerciseId: exercise.id,
      sessionId: state.sessionId,
      source: attemptSourceFor(mode),
      attemptNo: item.attemptNo,
      answer,
      durationMs: elapsedMs(state, now),
      createdAt: new Date().toISOString(),
    });
    dispatch({ type: "answer", key: item.key, answer, grade, now });
  };
  const goNext = () => dispatch({ type: "next", key: item.key, now: clock() });
  const skip = () => dispatch({ type: "skip", key: item.key, now: clock() });

  const position = state.items.filter((i) => i.attemptNo === item.attemptNo);
  const x = position.indexOf(item) + 1;
  const total = position.length;
  const modeLabel = set
    ? `ชุดฝึก · ${REPLAY_SKILL_LABEL_TH[set.skill]}`
    : mode !== "practice" ? undefined : skill === null ? "เล่นซ้ำ" : `เล่นซ้ำ · ${REPLAY_SKILL_LABEL_TH[skill]}`;

  return (
    <PlayerFrame
      headingRef={heading}
      title={item.step.sectionTitle.th}
      x={x}
      total={total}
      answered={Boolean(record)}
      tone={record ? feedbackTone(exercise.type, record.grade) : undefined}
      // a session is not resumed: once something was answered, × asks first (src/components/player/leave.ts)
      leave={answered.size > 0 ? (set ? LEAVE_SET : LEAVE_LESSON) : undefined}
      modeLabel={modeLabel}
      badge={
        modeLabel ? (
          <p aria-hidden className="self-start rounded-full border border-hint/40 bg-hint-soft px-2.5 py-0.5 text-sm font-medium text-hint-fg">
            {modeLabel}
          </p>
        ) : null
      }
      note={isRetryRound(state) ? <p className="text-sm font-medium text-hint-fg">ทบทวนข้อที่ตอบผิด</p> : null}
      bar={
        <>
          <Feedback type={exercise.type} grade={record?.grade} lines={isRetryable(exercise.type) ? correctAnswerText(exercise) : []} />
          {graded && record && (
            <button
              ref={nextButton}
              type="button"
              disabled={!canAdvance(state)}
              onClick={goNext}
              // the focus announcement carries the result (iOS VoiceOver often drops the polite live-region text that changes at the same moment)
              aria-describedby={FEEDBACK_ID}
              // Enter submitted the form, focus moved here inside the same keydown: a held key repeats onto this button and must not skip the feedback
              onKeyDown={(e) => { if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault(); }}
              className={buttonClass("primary")}
            >
              ถัดไป
            </button>
          )}
        </>
      }
    >
      {item.step.supported ? (
        <div key={item.key} className="flex flex-1 flex-col">
          <AiContext.Provider value={ai}>
            {renderExercise(exercise, { vocab, onAnswer, onContinue: skip, result: record?.grade })}
          </AiContext.Provider>
        </div>
      ) : (
        <Card pad="p-4" bg="bg-surface" className="flex flex-col gap-3">
          <p className="text-lg font-bold">ยังไม่รองรับ</p>
          <p className="text-sm text-muted">แบบฝึกหัดชนิดนี้ยังเล่นไม่ได้ในเวอร์ชันนี้ ข้ามไปก่อนได้</p>
          <button type="button" onClick={skip} className={buttonClass("secondary")}>ข้าม</button>
        </Card>
      )}
    </PlayerFrame>
  );
}

export const FEEDBACK_ID = "step-feedback";

/** The bar's tone for a recorded answer: right or wrong, or none when the type has no right or wrong (self-rated, saved). */
export function feedbackTone(type: ExerciseType, grade: Grade | undefined): BarTone | undefined {
  if (!grade || !isRetryable(type)) return undefined;
  return grade.correct ? "good" : "bad";
}

/** The ✓ / ✗ in a ring (ui-v3). */
const MARK = "grid size-10 shrink-0 place-items-center rounded-full border-2 border-current text-xl font-bold";

/**
 * One live region, always mounted, so screen readers announce the text when it changes. Shared with the drill player.
 * Its text is the same as before ui-v3 ("✓ ถูกต้อง" / "✗ ยังไม่ถูก", then the correct answer), so screen readers hear the
 * same: the ring and the words are separate flex items joined by a space (a whitespace-only flex item is not drawn).
 */
export function Feedback({ type, grade, lines }: { type: ExerciseType; grade: Grade | undefined; lines: string[] }) {
  let body: ReactNode = null;
  let tone = "";
  if (grade && !isRetryable(type)) {
    body = "บันทึกแล้ว";
    tone = "text-sm text-muted";
  } else if (grade?.correct) {
    body = (
      <span className="flex items-center gap-3">
        {/* only the ✓ pops: a wrong answer is acknowledged, not celebrated (.feedback-pop, globals.css) */}
        <span className={`feedback-pop ${MARK}`}>✓</span>{" "}
        <span className="text-xl font-bold">ถูกต้อง</span>
      </span>
    );
    tone = "text-good-fg";
  } else if (grade) {
    body = (
      <span className="flex items-start gap-3">
        <span className={MARK}>✗</span>{" "}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-xl font-bold">ยังไม่ถูก</span>
          {lines.length > 0 && (
            <>
              <span className="mt-1 block text-sm text-muted">คำตอบที่ถูกต้อง</span>
              {lines.map((l, i) => <span key={i} lang="en" className="block break-words text-base font-semibold text-fg">{l}</span>)}
            </>
          )}
        </span>
      </span>
    );
    tone = "text-bad-fg";
  }
  return <div id={FEEDBACK_ID} role="status" className={`-mx-1 max-h-[30dvh] overflow-y-auto px-1 ${body ? tone : ""}`}>{body}</div>;
}
