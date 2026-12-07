"use client";
import { useMemo, useState } from "react";
import { shown, type ExerciseProps } from "./types";
import { arrangeTiles } from "./ui/arrange-tiles";
import { CheckButton } from "./ui/CheckButton";
import { Instruction } from "./ui/Instruction";
import { Mark } from "./ui/Mark";
import { ExerciseShell } from "./ui/ExerciseShell";
import { Tile } from "./ui/Tile";
import { capitaliseFirst } from "./ui/tile-label";
import { rightWrong, toneClass } from "./ui/tone";

export function ArrangeWords({ exercise, onAnswer, result, reveal = true }: ExerciseProps<"arrange_words">) {
  const seen = shown(result, reveal);
  const [placed, setPlaced] = useState<number[]>([]); // indexes into tiles, in tap order
  const [submitted, setSubmitted] = useState(false);
  const locked = submitted || result !== undefined;

  // The tiles in pool order: built here from the full exercise, or already built by the server (the concealed checkpoint).
  const tiles = useMemo(() => ("tiles" in exercise ? exercise.tiles : arrangeTiles(exercise)), [exercise]);
  const label = (i: number) => tiles[i].label;
  const remaining = tiles.map((_, i) => i).filter((i) => !placed.includes(i));
  const complete = placed.length === tiles.length;
  const answerTone = seen ? rightWrong(seen.correct) : "idle";

  function check() {
    if (locked || !complete) return;
    setSubmitted(true);
    onAnswer({ kind: "text", text: placed.map((i) => tiles[i].word).join(" ") });
  }

  return (
    <ExerciseShell>
      <Instruction th={exercise.instruction.th} en={exercise.instruction.en} />
      <ul
        aria-label="คำตอบของคุณ"
        data-state={answerTone}
        lang="en"
        className={`flex min-h-16 flex-wrap gap-2 rounded-[14px] border border-dashed p-3 ${toneClass(answerTone)}`}
      >
        {placed.map((i, n) => (
          <li key={i}>
            <Tile tone={seen ? answerTone : "selected"} disabled={locked} onClick={() => setPlaced(placed.filter((p) => p !== i))}>
              {n === 0 ? capitaliseFirst(label(i)) : label(i)}
            </Tile>
          </li>
        ))}
        {seen ? (
          <li className={`self-center text-sm font-semibold ${answerTone === "right" ? "text-good-fg" : "text-bad-fg"}`}>
            <Mark ok={seen.correct} />
          </li>
        ) : null}
      </ul>
      {placed.length === 0 ? <p className="-mt-2 text-xs text-muted">แตะคำด้านล่างเพื่อเรียงประโยค</p> : null}
      <ul aria-label="คำที่เหลือ" lang="en" className="flex min-h-12 flex-wrap gap-2">
        {remaining.map((i) => (
          <li key={i}>
            <Tile tone="idle" disabled={locked} onClick={() => setPlaced([...placed, i])}>
              {label(i)}
            </Tile>
          </li>
        ))}
      </ul>
      <CheckButton hidden={result !== undefined} disabled={locked || !complete} onClick={check} />
    </ExerciseShell>
  );
}
