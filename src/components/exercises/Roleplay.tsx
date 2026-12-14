"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { PlayButtons, useExerciseAudio } from "@/components/audio/AudioControls";
import { buttonClass, CHIP } from "@/components/ui/button-styles";
import { MAX_ROLEPLAY_REPLY_CHARS } from "@/lib/answers/roleplay";
import type { ExerciseProps } from "./types";
import { AiChat } from "./ui/AiChat";
import { Card } from "./ui/Card";
import { ExerciseShell } from "./ui/ExerciseShell";
import { Instruction } from "./ui/Instruction";
import { keepInView } from "./ui/keep-in-view";
import { TAP_GUARD_MS, tapClock } from "./ui/tap-guard";
import { FIELD, fieldToneClass } from "./ui/tone";

const SMALL = "text-sm font-medium text-muted";

/**
 * A scripted conversation, no AI: the lesson gives the partner's lines. Each turn: read or hear the line, answer aloud
 * ("พูดแล้ว") or in writing ("พิมพ์แทน"), see a sample reply, and the partner's next line follows. After the last turn the
 * learner ticks the goals they met and saves. ONE attempt for the whole exercise (how each turn was answered, what was
 * typed, the ticks), never one per turn. Never scored, never retried (like speak_answer). With no English voice the lines
 * are text only and the conversation works the same.
 * One tap answers one turn: the buttons of the next turn appear where the old ones were, so a tap within TAP_GUARD_MS of an
 * answer (the second half of a double tap) is ignored. "ย้อนกลับ" leaves the text box for the two buttons again; it answers
 * nothing and throws the draft away.
 * The text box keeps the learner's OWN writing (autocorrect, spellcheck and automatic capitals off); what was typed is
 * rendered as text, never as markup.
 * With the server's flag on, "คุยต่อกับ AI" (AiChat) appears under the saved answer: practice only, it changes nothing here.
 */
export function Roleplay({ exercise, onAnswer, onContinue, result }: ExerciseProps<"roleplay">) {
  const turns = exercise.turns ?? [];
  const { goals } = exercise;
  const audio = useExerciseAudio(turns[0]?.partner.en ?? "");
  const [replies, setReplies] = useState<(string | null)[]>([]); // null = answered aloud
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const [met, setMet] = useState<boolean[]>(() => goals.map(() => false));
  const [sent, setSent] = useState(false);
  const tail = useRef<HTMLDivElement>(null);
  const lastReply = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const saidButton = useRef<HTMLButtonElement>(null);
  const lastAction = useRef(Number.NEGATIVE_INFINITY); // when the last answer (or "ย้อนกลับ") happened, on tapClock
  const cameBack = useRef(false);

  // An answer puts a reply bubble, the sample and the partner's next line (or the goals) on the page and removes the button
  // that was pressed. Focus goes to the reply that just appeared (a named group) so a screen reader reads on from there
  // instead of falling to <body>; and the next action, pushed under the sticky action bar on a small phone, is shown.
  // Not on the first render: the player shows a new step from the top.
  useEffect(() => {
    if (replies.length === 0) return;
    lastReply.current?.focus({ preventScroll: true });
    keepInView(tail.current);
  }, [replies.length]);
  // The text box opens the on-screen keyboard: keep the box and "ส่ง" above it (the keyboard resizes visualViewport).
  useEffect(() => {
    if (!typing) {
      // "ย้อนกลับ" removed the box that had focus: put it on the first of the two buttons, not on <body>
      if (cameBack.current) saidButton.current?.focus({ preventScroll: true });
      cameBack.current = false;
      return;
    }
    keepInView(tail.current);
    const vv = window.visualViewport;
    const onResize = () => { if (document.activeElement === field.current) keepInView(tail.current); };
    vv?.addEventListener("resize", onResize);
    return () => vv?.removeEventListener("resize", onResize);
  }, [typing]);

  if (turns.length === 0) {
    // the players never show a roleplay without turns (registry canPlay); if one gets here anyway the learner can go on
    return (
      <ExerciseShell>
        <Instruction th={exercise.instruction.th} en={exercise.instruction.en} />
        <div className="rounded-xl border border-hint/40 bg-hint-soft p-3.5 text-sm leading-relaxed text-hint-fg">
          <p>ข้อนี้ยังเล่นไม่ได้ ข้ามไปก่อนได้</p>
          <div className="mt-2"><button type="button" className={CHIP} onClick={onContinue}>ข้าม</button></div>
        </div>
      </ExerciseShell>
    );
  }

  const finished = replies.length >= turns.length;
  const locked = sent || result !== undefined;
  const tooSoon = () => tapClock.now() - lastAction.current < TAP_GUARD_MS;
  const reply = (text: string | null) => {
    if (tooSoon()) return;
    lastAction.current = tapClock.now();
    setReplies((r) => [...r, text]); setTyping(false); setDraft("");
  };
  const openBox = () => { if (!tooSoon()) setTyping(true); };
  const back = () => { lastAction.current = tapClock.now(); cameBack.current = true; setTyping(false); setDraft(""); };
  // a key held down must not press the button again and again (the guard above would let it through after 400 ms)
  const noRepeat = (e: KeyboardEvent<HTMLButtonElement>) => { if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault(); };
  const send = () => { const text = draft.trim(); if (text !== "") reply(text); };
  const finish = () => {
    if (locked) return;
    setSent(true);
    onAnswer({ kind: "roleplay", turns: replies.map((r) => (r === null ? { mode: "spoken" } : { mode: "typed", text: r })), goals: met });
  };

  return (
    <ExerciseShell>
      <Instruction th={exercise.instruction.th} en={exercise.instruction.en} />
      <Card pad="px-4 py-3">
        <p className="text-[15px] leading-relaxed text-fg">{exercise.scenario.th}</p>
        <p lang="en" className="text-sm text-muted">{exercise.scenario.en}</p>
      </Card>
      <ol aria-label="บทสนทนา" className="flex flex-col gap-3">
        {turns.slice(0, finished ? turns.length : replies.length + 1).map((turn, i) => (
          <li key={i} className="flex flex-col gap-2">
            <div className="mr-8 flex flex-col gap-1 rounded-[20px] rounded-bl-md border border-line bg-card px-3.5 py-2.5">
              <p className={SMALL}>คู่สนทนา</p>
              <p lang="en" className="break-words text-[17px] leading-[1.4] text-fg">{turn.partner.en}</p>
              {turn.partner.th ? <p className="text-sm leading-relaxed text-muted">{turn.partner.th}</p> : null}
              {i === replies.length ? <span className="mt-1 self-start"><PlayButtons audio={audio} text={turn.partner.en} named /></span> : null}
            </div>
            {i < replies.length ? (
              // outline-none: focus is put here by script only (tabIndex -1), the bubble must look the same as before
              <div
                ref={i === replies.length - 1 ? lastReply : undefined} role="group" tabIndex={-1} aria-label={`คำตอบของคุณ ตาที่ ${i + 1}`}
                className="ml-8 flex flex-col gap-1 rounded-[20px] rounded-br-md border border-line bg-surface px-3.5 py-2.5 outline-none"
              >
                <p className={SMALL}>คุณ</p>
                {replies[i] === null ? <p className="text-sm text-muted">(พูดตอบแล้ว)</p> : <p lang="en" className="break-words text-[17px] leading-[1.4] text-fg">{replies[i]}</p>}
                <p className={`${SMALL} mt-1`}>ตัวอย่างคำตอบ</p>
                <p lang="en" className="break-words text-[15px] leading-[1.4] text-fg">{turn.sample.en}</p>
                <p className="text-sm leading-relaxed text-muted">{turn.sample.th}</p>
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      <div ref={tail} className="mt-auto flex flex-col gap-3">
        {!finished ? (
          <>
            <p className="flex items-baseline justify-between gap-3 text-sm text-muted">
              <span>{turns[replies.length].hint?.th ?? "ตอบคู่สนทนาเป็นภาษาอังกฤษ"}</span>
              <span className="shrink-0 font-medium">ตาที่ {replies.length + 1} / {turns.length}</span>
            </p>
            {typing ? (
              <>
                <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
                  <input
                    ref={field} type="text" value={draft} onChange={(e) => setDraft(e.target.value)} lang="en" aria-label="พิมพ์คำตอบของคุณ" autoFocus
                    maxLength={MAX_ROLEPLAY_REPLY_CHARS} autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false}
                    onFocus={() => keepInView(tail.current)} className={`${FIELD} ${fieldToneClass("idle")}`}
                  />
                  <button type="submit" disabled={draft.trim() === ""} className={buttonClass("primary", "px-5")}>ส่ง</button>
                </form>
                {/* under the box, at the left: away from "ส่ง", and outside the form so Enter never reaches it */}
                <button type="button" onClick={back} className="-mt-1 inline-flex min-h-11 min-w-11 items-center gap-1.5 self-start rounded-xl px-1.5 text-sm font-medium text-muted">
                  <span aria-hidden="true">←</span>ย้อนกลับ
                </button>
              </>
            ) : (
              // keyed by the turn: the next turn gets new buttons, a tap already on its way to the old ones goes nowhere
              <div key={replies.length} className="flex gap-2.5">
                <button ref={saidButton} type="button" onClick={() => reply(null)} onKeyDown={noRepeat} className={buttonClass("primary", "flex-1")}>พูดแล้ว</button>
                <button type="button" onClick={openBox} onKeyDown={noRepeat} className={buttonClass("secondary", "flex-1")}>พิมพ์แทน</button>
              </div>
            )}
          </>
        ) : (
          <>
            <fieldset className="rounded-[20px] border border-line bg-card px-4 py-2">
              <legend className="px-1 text-sm font-medium text-muted">ทำได้ตามเป้าหมายไหม</legend>
              {goals.map((g, i) => (
                <label key={i} className="flex min-h-11 items-center gap-3 border-t border-line py-2 first-of-type:border-t-0">
                  <input
                    type="checkbox" checked={met[i]} disabled={locked} onChange={(e) => setMet((m) => m.map((v, k) => (k === i ? e.target.checked : v)))}
                    className="size-5 shrink-0 accent-accent"
                  />
                  <span className="flex flex-col">
                    <span className="text-[15px] leading-[1.4] text-fg">{g.th}</span>
                    <span lang="en" className="text-sm text-muted">{g.en}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            {result === undefined ? <button type="button" disabled={sent} onClick={finish} className={buttonClass("primary")}>บันทึกผล</button> : null}
            {/* optional practice with AI after the answer is saved (renders nothing unless the server's flag is on) */}
            <AiChat exerciseId={exercise.id} ready={result !== undefined} />
          </>
        )}
      </div>
    </ExerciseShell>
  );
}
