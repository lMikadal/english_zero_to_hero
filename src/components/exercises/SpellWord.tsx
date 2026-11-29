"use client";
import { useState } from "react";
import { NO_AUDIO_NOTE, useExerciseAudio } from "@/components/audio/AudioControls";
import { CHIP } from "@/components/ui/button-styles";
import { spellDiff, spellingHint } from "@/lib/answers/spell-word";
import { shown, type ExerciseProps } from "./types";
import { AudioCard } from "./ui/AudioCard";
import { Card } from "./ui/Card";
import { CheckButton } from "./ui/CheckButton";
import { ExerciseShell } from "./ui/ExerciseShell";
import { Instruction } from "./ui/Instruction";
import { Mark } from "./ui/Mark";
import { FIELD, fieldToneClass, rightWrong, type Tone } from "./ui/tone";

const LETTERS = "font-mono text-lg tracking-[0.2em] text-fg";

/**
 * Hear the word, see its Thai meaning, type the spelling. Graded automatically by the player (a text answer, compared with
 * the word's accepted spellings) and retried like dictation.
 * No English voice: the item is NOT skipped (unlike dictation, the meaning is a cue of its own): a hint with the first
 * letter and the number of letters takes the place of the sound.
 */
export function SpellWord({ exercise, vocab, onAnswer, onContinue, result, reveal = true }: ExerciseProps<"spell_word">) {
  const entry = vocab[exercise.vocabId];
  const word = entry?.word ?? "";
  const seen = shown(result, reveal);
  const audio = useExerciseAudio(word);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const locked = result !== undefined || sent;
  const empty = text.trim() === "";
  const tone: Tone = seen ? rightWrong(seen.correct) : "idle";

  if (!entry) {
    // content:validate refuses a spell_word whose word is not in the bank; if one gets here anyway the learner can go on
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

  const hint = spellingHint(word);
  const check = () => {
    if (empty || locked) return;
    setSent(true);
    onAnswer({ kind: "text", text: text.trim() });
  };

  return (
    <ExerciseShell onSubmit={check}>
      <Instruction th={exercise.instruction.th} en={exercise.instruction.en} />
      <AudioCard audio={audio} text={word} />
      {audio.unavailable ? (
        <div className="rounded-xl border border-hint/40 bg-hint-soft p-3.5 text-[13px] leading-relaxed text-hint-fg">
          <p>{NO_AUDIO_NOTE}</p>
          <p data-testid="spelling-hint" className="mt-1.5 flex flex-col gap-0.5 text-[15px]">
            <span>คำใบ้ ({hint.letters} ตัวอักษร)</span>
            <span lang="en" className="break-words font-mono text-lg">{hint.pattern}</span>
          </p>
        </div>
      ) : null}
      <Card pad="px-4 py-3">
        <p className="text-[13px] text-muted">ความหมาย</p>
        <p className="text-xl font-medium leading-snug text-fg">{entry.th}</p>
      </Card>
      <input
        type="text"
        value={text}
        disabled={locked}
        data-state={tone}
        aria-invalid={tone === "wrong" || undefined}
        onChange={(e) => setText(e.target.value)}
        lang="en"
        aria-label="พิมพ์คำที่ได้ยิน"
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        className={`${FIELD} ${fieldToneClass(tone)}`}
      />
      {seen ? <p className="text-[13px] font-medium"><Mark ok={seen.correct} /></p> : null}
      {seen && !seen.correct ? <SpellingDiff typed={text} spellings={entry.spellings ?? [word]} /> : null}
      <CheckButton type="submit" hidden={result !== undefined} disabled={empty || sent} />
    </ExerciseShell>
  );
}

/** Where the typed word differs: never colour alone (underline + bold in the right spelling, strike-through in the typed one, and a sentence). */
function SpellingDiff({ typed, spellings }: { typed: string; spellings: readonly string[] }) {
  const diff = spellDiff(typed, spellings);
  return (
    <Card data-testid="spelling-diff" pad="px-4 py-3" className="flex flex-col gap-2">
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] text-muted">คำที่ถูก</span>
        <span lang="en" className={LETTERS}>
          {diff.target.map((c, i) => (c.ok ? <span key={i}>{c.ch}</span> : <mark key={i} className="bg-transparent font-bold text-fg underline decoration-2 underline-offset-4">{c.ch}</mark>))}
        </span>
      </p>
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] text-muted">ที่พิมพ์</span>
        <span lang="en" className={LETTERS}>
          {diff.typed.map((c, i) => (c.ok ? <span key={i}>{c.ch}</span> : <del key={i} className="text-muted">{c.ch}</del>))}
        </span>
      </p>
      <p className="text-[13px] leading-relaxed text-muted">
        {diff.fix.length > 0 ? `ดูตัวอักษรที่ ${diff.fix.join(", ")} ของคำที่ถูก (ขีดเส้นใต้)` : "มีตัวอักษรเกินมา (ขีดฆ่า)"}
      </p>
    </Card>
  );
}
