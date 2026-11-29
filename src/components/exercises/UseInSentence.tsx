"use client";
import { useEffect, useRef, useState } from "react";
import { useExerciseAudio } from "@/components/audio/AudioControls";
import { checkSentence, MIN_SENTENCE_WORDS } from "@/lib/answers/sentence-check";
import { AudioCard } from "../ui/AudioCard";
import { Card } from "../ui/Card";
import { CheckButton } from "../ui/CheckButton";
import { ExerciseShell } from "../ui/ExerciseShell";
import { Instruction } from "../ui/Instruction";
import { SelfRating } from "../ui/SelfRating";
import type { Phase3Entry, Phase3Props, SentenceAnswer, UseInSentenceExercise } from "./types";

const MAX_SAMPLES = 2;
const WRITING_LABELS = { ok: "เขียนได้", unsure: "ยังไม่มั่นใจ" } as const;
/** Kept free under the check button: the player's sticky action bar (its bottom padding) lies over the last pixels of the screen. */
const BAR_ROOM = 40;

/**
 * With the keyboard up (about 440px left at 360px) the word card, the prompt, the box and the button do not all fit. While the
 * box has focus, keep the bottom of `target` (the check button) inside the visible area: on focus and whenever the visible
 * area changes (the keyboard opening resizes `visualViewport`, not always the layout viewport).
 */
function keepAboveKeyboard(target: HTMLElement | null, field: HTMLElement | null) {
  if (!target || document.activeElement !== field) return;
  const vv = window.visualViewport;
  const visibleBottom = (vv ? vv.offsetTop + vv.height : window.innerHeight) - BAR_ROOM;
  const hidden = target.getBoundingClientRect().bottom - visibleBottom;
  if (hidden > 0) window.scrollBy({ top: hidden, behavior: "instant" });
}

/**
 * Write a sentence with the word. No AI: the device checks only what it can be sure of (a form of the word is in it, it has
 * three words), then shows model sentences ABOVE the two rating buttons and the learner rates their own sentence. The rating
 * is the answer; the typed sentence travels with it so a later AI check can grade it again.
 */
export function UseInSentence({ exercise, entry, onAnswer, result }: Phase3Props<UseInSentenceExercise, SentenceAnswer> & { entry: Phase3Entry }) {
  const audio = useExerciseAudio(entry.word);
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(false);
  const [rating, setRating] = useState<"ok" | "unsure" | null>(null);
  const state = checkSentence(text, entry);
  const samples = (exercise.samples ?? entry.examples ?? []).slice(0, MAX_SAMPLES);
  const locked = rating !== null || result !== undefined;
  const field = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const reveal = () => keepAboveKeyboard(bottom.current, field.current);
  useEffect(() => {
    const vv = window.visualViewport;
    const onResize = () => keepAboveKeyboard(bottom.current, field.current);
    vv?.addEventListener("resize", onResize);
    return () => vv?.removeEventListener("resize", onResize);
  }, []);

  const check = () => { if (state.ok && !checked) setChecked(true); };
  const rate = (r: "ok" | "unsure") => {
    if (locked) return;
    setRating(r);
    onAnswer({ kind: "self", rating: r, text: text.trim() });
  };
  const need = (met: boolean, label: string) => (
    <li data-met={met} className={`flex items-center gap-2 ${met ? "text-good-fg" : "text-muted"}`}>
      <span aria-hidden="true" className="w-4 text-center font-bold">{met ? "✓" : "○"}</span>
      <span>{label}</span>
      <span className="sr-only">{met ? "มีแล้ว" : "ยังไม่มี"}</span>
    </li>
  );

  return (
    <ExerciseShell onSubmit={check}>
      <Instruction th={exercise.instruction.th} en={exercise.instruction.en} />
      <AudioCard audio={audio} text={entry.word}>
        <p lang="en" className="break-words text-2xl font-bold leading-snug">{entry.word}</p>
        <p className="text-[15px] leading-relaxed text-muted">{entry.th}</p>
      </AudioCard>
      <p className="text-pretty text-[15px] leading-relaxed text-fg">{exercise.prompt}</p>
      <textarea
        aria-label="เขียนประโยคของคุณ"
        lang="en"
        rows={3}
        autoCapitalize="sentences"
        autoCorrect="off"
        spellCheck={false}
        value={text}
        readOnly={checked}
        aria-readonly={checked || undefined}
        onChange={(e) => setText(e.target.value)}
        ref={field}
        onFocus={reveal}
        className="min-h-24 w-full resize-none rounded-xl border border-control bg-surface p-3.5 text-base leading-normal text-fg read-only:bg-card"
      />
      {checked ? (
        <>
          <Card pad="px-4 py-3">
            <p className="text-[13px] text-muted">ตัวอย่างประโยค</p>
            <ul aria-label="ตัวอย่างประโยค" className="mt-1 flex flex-col gap-2.5">
              {samples.map((s) => (
                <li key={s.en}><p lang="en" className="break-words text-[17px] leading-snug text-fg">{s.en}</p><p className="text-sm leading-relaxed text-muted">{s.th}</p></li>
              ))}
            </ul>
          </Card>
          <p className="text-[13px] text-muted">เทียบกับตัวอย่าง แล้วประเมินประโยคของตัวเอง</p>
          <SelfRating chosen={rating} locked={locked} onRate={rate} labels={WRITING_LABELS} />
        </>
      ) : (
        <div ref={bottom} className="flex flex-1 flex-col gap-4">
          <ul aria-label="สิ่งที่ประโยคต้องมี" className="-mt-1 flex flex-col gap-1 text-[13px] font-medium">
            {need(state.hasWord, "มีคำที่กำหนด (รูปใดก็ได้ของคำนี้)")}
            {need(state.enoughWords, `อย่างน้อย ${MIN_SENTENCE_WORDS} คำ (ตอนนี้ ${state.words})`)}
          </ul>
          <CheckButton type="submit" disabled={!state.ok} />
        </div>
      )}
    </ExerciseShell>
  );
}
