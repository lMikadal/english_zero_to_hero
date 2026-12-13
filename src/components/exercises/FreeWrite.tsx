"use client";
import { useState } from "react";
import { countWords } from "@/lib/answers/grade";
import type { ExerciseProps } from "./types";
import { AiFeedback } from "./ui/AiFeedback";
import { CheckButton } from "./ui/CheckButton";
import { Checklist, noTicks, setTick } from "./ui/Checklist";
import { ExerciseShell } from "./ui/ExerciseShell";
import { Instruction, Prompt } from "./ui/Instruction";

// Never graded and never styled right/wrong; the optional AI advice under it (AiFeedback) does not change that. The player shows the "saved" status for non-retryable exercises.
export function FreeWrite({ exercise, onAnswer, result }: ExerciseProps<"free_write">) {
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [ticks, setTicks] = useState(() => noTicks(exercise.checklist));
  const locked = submitted || result !== undefined;
  const words = countWords(text);
  const enough = words >= exercise.minWords;

  function check() {
    if (locked || !enough) return;
    setSubmitted(true);
    onAnswer(exercise.checklist ? { kind: "text", text, checklist: ticks } : { kind: "text", text });
  }

  return (
    <ExerciseShell>
      <Instruction th={exercise.instruction.th} en={exercise.instruction.en} />
      <Prompt lang="en">{exercise.prompt}</Prompt>
      <textarea
        aria-label="เขียนคำตอบ"
        lang="en"
        rows={7}
        autoCapitalize="sentences"
        autoCorrect="off"
        spellCheck={false}
        value={text}
        readOnly={locked}
        aria-readonly={locked || undefined}
        onChange={(e) => setText(e.target.value)}
        className="min-h-36 w-full rounded-xl border border-control bg-surface p-3.5 text-base leading-normal text-fg read-only:bg-card"
      />
      <p data-testid="word-count" className={`-mt-2 text-sm font-medium ${enough ? "text-good-fg" : "text-muted"}`}>
        {words} / {exercise.minWords} คำ
      </p>
      {exercise.checklist ? (
        <Checklist items={exercise.checklist} ticks={ticks} locked={locked} onTick={(i, v) => setTicks((t) => setTick(t, i, v))} />
      ) : null}
      <CheckButton inPlace hidden={result !== undefined} disabled={locked || !enough} onClick={check} />
      {/* advice only, after the answer is saved; nothing at all unless the server's flag is on (docs/plans/ai-plan.md D1, D2) */}
      <AiFeedback exerciseId={exercise.id} text={text} ready={locked} />
    </ExerciseShell>
  );
}
