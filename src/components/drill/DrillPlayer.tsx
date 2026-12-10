"use client";
// Plays one weakness drill or retest (docs/PROGRESS.md 3.1) with the lesson player's state machine and exercise components.
// - drill: right or wrong and the right answer show at once after each answer (as in a lesson), no retry round.
// - retest: nothing about right or wrong while answering (as in the monthly checkpoint), no retry round; the score is shown
//   at the end.
// Every answer goes once through the offline queue as a `drill` / `retest` attempt that names its set (`meta`); the server
// stores it only when the exercise belongs to that set.
import type { ReactNode } from "react";
import { useEffect, useReducer, useRef, useState } from "react";
import { Card } from "@/components/exercises/ui/Card";
import { CheckLabelContext } from "@/components/exercises/ui/CheckButton";
import { canPlay, renderExercise } from "@/components/exercises/registry";
import type { VocabLookup } from "@/components/exercises/types";
import { FEEDBACK_ID, Feedback, feedbackTone } from "@/components/player/LessonPlayer";
import { LEAVE_DRILL, LEAVE_RETEST } from "@/components/player/leave";
import { PlayerFrame } from "@/components/player/PlayerFrame";
import { canAdvance, createPlayerState, currentItem, elapsedMs, playerReducer, recordsAttempt } from "@/components/player/player-state";
import { buttonClass } from "@/components/ui/button-styles";
import { correctAnswerText, gradeExercise, isRetryable } from "@/lib/answers/grade";
import { newId, type AttemptAnswer, type DrillMeta } from "@/lib/attempts/contract";
import type { SessionProgress } from "@/lib/drills/session";
import type { DrillItem, DrillMode } from "@/lib/drills/types";
import type { SyncSink } from "@/lib/offline/sink";

/**
 * One answered item, in play order: the attempt id sent for it (null = stored before this page, in the resumed session) and
 * its score as graded on the device (null = self-rated). Skipped items are not in the list.
 */
export type DrillAnswered = { attemptId: string | null; score: number | null };

/** What a retest exercise is given once its answer is stored: the same for every answer, so it shows nothing. */
const SAVED = { correct: true, score: 1 } as const;

export type DrillPlayerProps = {
  mode: DrillMode;
  items: DrillItem[];
  vocab: VocabLookup;
  sink: SyncSink;
  meta: DrillMeta;
  /** The weak point's Thai label, shown in the header pill. */
  label: string;
  /** A session of this set left midway: continue it (same session id, only the items it has no answer to yet). */
  resume?: SessionProgress | null;
  /** The screen after the last item. */
  end(answered: DrillAnswered[]): ReactNode;
  /** Monotonic clock in ms; tests pass a fake. */
  clock?: () => number;
};

export function DrillPlayer({ mode, items, vocab, sink, meta, label, resume = null, end, clock = () => performance.now() }: DrillPlayerProps) {
  const [state, dispatch] = useReducer(playerReducer, undefined, () => {
    const done = new Set(resume?.answered.map((a) => a.exerciseId));
    return createPlayerState({
      lesson: { sections: items.filter((it) => !done.has(it.id)).map((it) => ({ skill: it.section.skill, title: it.section.title, exercises: [it.exercise] })) },
      sessionId: resume?.sessionId ?? newId(), now: clock(), isSupported: canPlay, retry: false,
    });
  });
  const [sent] = useState(() => new Map<string, string>()); // step key -> attempt id: one answer per item
  const heading = useRef<HTMLHeadingElement>(null);
  const shownKey = useRef<string | null>(null);
  const nextButton = useRef<HTMLButtonElement>(null);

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
    // the pressed button is gone once the answer is recorded: move focus on to ถัดไป on purpose
    if (hasRecord) nextButton.current?.focus();
  }, [hasRecord, stepKey]);

  if (state.phase === "complete") {
    const before: DrillAnswered[] = (resume?.answered ?? []).map((a) => ({ attemptId: null, score: a.score }));
    const now: DrillAnswered[] = state.items.flatMap((i) => (i.key in state.answers ? [{ attemptId: sent.get(i.key) ?? null, score: state.answers[i.key].grade.score }] : []));
    return <>{end([...before, ...now])}</>;
  }

  const item = currentItem(state);
  const { exercise } = item.step;
  const record = state.answers[item.key];
  const stores = recordsAttempt(item);
  const retest = mode === "retest";

  const onAnswer = (answer: AttemptAnswer) => {
    if (!stores || record || sent.has(item.key)) return;
    const grade = gradeExercise(exercise, answer, (id) => vocab[id]);
    if ("error" in grade) {
      // a component produced an answer the contract rejects: never strand the learner on it
      console.error(`Cannot grade ${exercise.id}: ${grade.error}`);
      dispatch({ type: "broken", key: item.key });
      return;
    }
    const id = newId();
    sent.set(item.key, id);
    const now = clock();
    sink.sendAttempt({
      id, exerciseId: exercise.id, sessionId: state.sessionId, source: mode, attemptNo: 1, answer,
      durationMs: elapsedMs(state, now), createdAt: new Date().toISOString(), drill: meta,
    });
    dispatch({ type: "answer", key: item.key, answer, grade, now });
  };
  const goNext = () => dispatch({ type: "next", key: item.key, now: clock() });
  const skip = () => dispatch({ type: "skip", key: item.key, now: clock() });

  const frame = (
    <PlayerFrame
      headingRef={heading}
      title={item.step.sectionTitle.th}
      x={state.index + 1}
      total={state.items.length}
      answered={Boolean(record)}
      // a retest shows no right or wrong, so its bar is never tinted
      tone={record && !retest ? feedbackTone(exercise.type, record.grade) : undefined}
      // a set left midway is resumed today: once something was answered here, × says so before leaving
      leave={sent.size > 0 ? (retest ? LEAVE_RETEST : LEAVE_DRILL) : undefined}
      badge={
        <p className="self-start rounded-full border border-hint/40 bg-hint-soft px-2.5 py-0.5 text-xs font-medium text-hint-fg">
          {retest ? "บททดสอบ" : "บทฝึก"} · {label}
        </p>
      }
      bar={
        <>
          {retest ? (
            <div id={FEEDBACK_ID} role="status" className="text-sm text-muted">{record ? "บันทึกคำตอบแล้ว" : ""}</div>
          ) : (
            <Feedback type={exercise.type} grade={record?.grade} lines={isRetryable(exercise.type) ? correctAnswerText(exercise) : []} />
          )}
          {stores && record && (
            <button
              ref={nextButton}
              type="button"
              disabled={!canAdvance(state)}
              onClick={goNext}
              aria-describedby={FEEDBACK_ID}
              // a held Enter submitted the form and focus moved here in the same keydown: the repeat must not skip the step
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
          {renderExercise(exercise, { vocab, onAnswer, onContinue: skip, result: retest && record ? SAVED : record?.grade, reveal: !retest })}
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
  return retest ? <CheckLabelContext.Provider value="ยืนยันคำตอบ">{frame}</CheckLabelContext.Provider> : frame;
}
