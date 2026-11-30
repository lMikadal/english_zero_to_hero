"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useExerciseAudio } from "@/components/audio/AudioControls";
import { CHIP } from "@/components/ui/button-styles";
import { checkSentence, MAX_MODEL_SENTENCES, MAX_SENTENCE_CHARS, MIN_SENTENCE_WORDS } from "@/lib/answers/sentence-check";
import type { ExerciseProps } from "./types";
import { AudioCard } from "./ui/AudioCard";
import { Card } from "./ui/Card";
import { CheckButton } from "./ui/CheckButton";
import { ExerciseShell } from "./ui/ExerciseShell";
import { Instruction } from "./ui/Instruction";
import { MixedText } from "./ui/MixedText";
import { SelfRating } from "./ui/SelfRating";

const WRITING_LABELS = { ok: "เขียนได้", unsure: "ยังไม่มั่นใจ" } as const;
/** Kept free under the check button: the player's sticky action bar (its bottom padding) lies over the last pixels of the screen. */
const BAR_ROOM = 40;

/**
 * With the keyboard up (about 440px left at 360px) the word card, the prompt, the box and the button do not all fit. While the
 * box has focus, keep the bottom of `target` (the check button) inside the visible area: on focus and whenever the visible
 * area changes (the keyboard opening resizes `visualViewport`, not always the layout viewport).
 */
function keepAboveKeyboard(target: HTMLElement | null, field: HTMLElement | null) {
  if (document.activeElement === field) keepInView(target);
}

/** Scrolls just enough to bring the bottom of `target` above the action bar (and the keyboard); nothing when it already is. */
function keepInView(target: HTMLElement | null) {
  if (!target) return;
  const vv = window.visualViewport;
  const visibleBottom = (vv ? vv.offsetTop + vv.height : window.innerHeight) - BAR_ROOM;
  const hidden = target.getBoundingClientRect().bottom - visibleBottom;
  if (hidden > 0) window.scrollBy({ top: hidden, behavior: "instant" });
}

/**
 * Write a sentence with the word. No AI: the device checks only what it can be sure of (a form of the word is in it, it has
 * three words; the server checks the same before it stores anything), then shows model sentences ABOVE the two rating buttons
 * and the learner rates their own sentence. The rating is the answer; the typed sentence travels with it so a later AI check
 * can grade it again. Never scored, never retried (like speak_answer).
 * The box keeps the learner's OWN writing: autocorrect, spellcheck and automatic capitals are all off, so what is stored is
 * what the learner can do, not what the keyboard fixed.
 */
export function UseInSentence({ exercise, vocab, onAnswer, onContinue, result }: ExerciseProps<"use_in_sentence">) {
  const entry = vocab[exercise.vocabId];
  const audio = useExerciseAudio(entry?.word ?? "");
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(false);
  const [rating, setRating] = useState<"ok" | "unsure" | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const ratingRow = useRef<HTMLDivElement>(null);
  const models = useRef<HTMLDivElement>(null);
  const modelsTitle = useId();
  const ratingHint = useId();
  // The check button is gone once it is pressed. Without this, focus falls to <body> and a screen reader says nothing about
  // what appeared: focus goes to the model sentences (named by their title, described by the line that asks for the rating);
  // the next stop is the first rating button. preventScroll: the scrolling is done just below.
  // The model sentences also push the rating buttons down, on a small phone under the action bar: show them.
  useEffect(() => {
    if (!checked) return;
    models.current?.focus({ preventScroll: true });
    keepInView(ratingRow.current);
  }, [checked]);
  useEffect(() => {
    const vv = window.visualViewport;
    const onResize = () => keepAboveKeyboard(bottom.current, field.current);
    vv?.addEventListener("resize", onResize);
    return () => vv?.removeEventListener("resize", onResize);
  }, []);

  if (!entry || !entry.pos) {
    // content:validate refuses an item whose word is not in the bank; if one gets here anyway the learner can go on
    return (
      <ExerciseShell>
        <Instruction th={exercise.instruction.th} en={exercise.instruction.en} />
        <div className="rounded-xl border border-hint/40 bg-hint-soft p-3.5 text-[13px] leading-relaxed text-hint-fg">
          <p>ข้อนี้ยังเล่นไม่ได้ ข้ามไปก่อนได้</p>
          <div className="mt-2"><button type="button" className={CHIP} onClick={onContinue}>ข้าม</button></div>
        </div>
      </ExerciseShell>
    );
  }

  const state = checkSentence(text, { word: entry.word, pos: entry.pos, forms: entry.forms });
  const samples = (exercise.samples ?? entry.examples ?? []).slice(0, MAX_MODEL_SENTENCES);
  const locked = rating !== null || result !== undefined;
  const reveal = () => keepAboveKeyboard(bottom.current, field.current);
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
      <p data-testid="sentence-prompt" className="text-pretty text-[15px] leading-relaxed text-fg"><MixedText text={exercise.prompt} /></p>
      <textarea
        ref={field}
        aria-label="เขียนประโยคของคุณ"
        lang="en"
        rows={3}
        maxLength={MAX_SENTENCE_CHARS}
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        value={text}
        readOnly={checked}
        aria-readonly={checked || undefined}
        onChange={(e) => setText(e.target.value)}
        onFocus={reveal}
        className="min-h-24 w-full resize-none rounded-xl border border-control bg-surface p-3.5 text-base leading-normal text-fg read-only:bg-card"
      />
      {checked ? (
        <>
          {/* outline-none: focus is put here by script only (tabIndex -1), the card must look the same as before */}
          <Card ref={models} pad="px-4 py-3" role="group" tabIndex={-1} aria-labelledby={modelsTitle} aria-describedby={ratingHint} className="outline-none">
            <p id={modelsTitle} className="text-[13px] text-muted">ตัวอย่างประโยค</p>
            <ul aria-label="ตัวอย่างประโยค" className="mt-1 flex flex-col gap-2.5">
              {samples.map((s) => (
                <li key={s.en}><p lang="en" className="break-words text-[17px] leading-snug text-fg">{s.en}</p><p className="text-sm leading-relaxed text-muted">{s.th}</p></li>
              ))}
            </ul>
          </Card>
          <p id={ratingHint} className="text-[13px] text-muted">เทียบกับตัวอย่าง แล้วประเมินประโยคของตัวเอง</p>
          <SelfRating ref={ratingRow} chosen={rating} locked={locked} onRate={rate} labels={WRITING_LABELS} />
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
