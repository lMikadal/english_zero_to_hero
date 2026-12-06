"use client";
import { useState } from "react";
import { useExerciseAudio } from "@/components/audio/AudioControls";
import { RecordCompare } from "@/components/recording/RecordCompare";
import { PlaybackScope } from "@/lib/recording/playback-scope";
import type { ExerciseProps } from "./types";
import { AudioCard } from "./ui/AudioCard";
import { Card } from "./ui/Card";
import { Checklist, noTicks, setTick } from "./ui/Checklist";
import { ExerciseShell } from "./ui/ExerciseShell";
import { Instruction } from "./ui/Instruction";
import { SelfRating } from "./ui/SelfRating";

// Self-rated speaking: the two rating buttons are the answer. The sample answer appears only after rating.
// The question can be heard through the same play buttons as the sound exercises (hidden without sound).
export function SpeakAnswer({ exercise, onAnswer, result, reveal = true }: ExerciseProps<"speak_answer">) {
  const audio = useExerciseAudio(exercise.prompt);
  const [rating, setRating] = useState<"ok" | "unsure" | null>(null);
  const [ticks, setTicks] = useState(() => noTicks(exercise.checklist));
  const revealed = rating !== null || result !== undefined;

  function rate(r: "ok" | "unsure") {
    if (revealed) return;
    setRating(r);
    onAnswer(exercise.checklist ? { kind: "self", rating: r, checklist: ticks } : { kind: "self", rating: r });
  }

  return (
    <PlaybackScope>
    <ExerciseShell>
      <Instruction th={exercise.instruction.th} en={exercise.instruction.en} />
      <AudioCard audio={audio} text={exercise.prompt}>
        <p lang="en" className="whitespace-pre-line break-words text-xl font-bold leading-snug">{exercise.prompt}</p>
      </AudioCard>
      <p className="text-[13px] text-muted">ลองพูดตอบออกเสียงแล้วประเมินตัวเอง</p>
      {/* there is no recorded model answer to compare with; hidden when answers are concealed (checkpoint, retest) */}
      {reveal ? <RecordCompare resetKey={exercise.id} compare={false} /> : null}
      {revealed && reveal ? (
        <Card pad="p-3.5">
          <p className="text-[13px] text-muted">ตัวอย่างคำตอบ</p>
          <p lang="en" className="break-words text-lg text-fg">{exercise.sampleAnswer}</p>
        </Card>
      ) : null}
      {exercise.checklist ? (
        <Checklist items={exercise.checklist} ticks={ticks} locked={revealed} onTick={(i, v) => setTicks((t) => setTick(t, i, v))} />
      ) : null}
      <SelfRating chosen={rating} locked={revealed} onRate={rate} />
    </ExerciseShell>
    </PlaybackScope>
  );
}
