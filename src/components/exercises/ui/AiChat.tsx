"use client";
// "คุยต่อกับ AI" under a roleplay (docs/plans/ai-plan.md D2-D5, 2, 3.5, 3.6, 3.10; PR 8). PRACTICE ONLY: it never calls
// onAnswer and never touches the score, weak points, the bar, ถัดไป or the offline queue.
// - Exists only when the server says the feature is on (conversationAvailable() on the page, AiContext from the player) and
//   only after the roleplay's own answer is saved (`ready`). Otherwise it renders nothing.
// - Every call costs the owner money, so: a call only on the learner's tap on ส่ง or Enter; one at a time; never retried by
//   itself (a failed message stays in the field until the learner sends it again); after the last turn, conversation_over
//   or an error that trying again cannot fix, the field is gone and nothing more can be sent; a conversation that would
//   pass the contract's bounds ends here instead of being sent; leaving the step (ถัดไป) aborts a running call.
// - The transcript lives in this component's state only (the server stores nothing): leaving the step throws it away.
// - Every string from the model is rendered as React text (escaped), never as HTML or markdown (plan 3.10).
import { useContext, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { PlayButtons, useExerciseAudio, type ExerciseAudio } from "@/components/audio/AudioControls";
import { buttonClass } from "@/components/ui/button-styles";
import { buildConversationRequest, chatCanRetry, chatProblemText, type ChatProblem } from "@/lib/conversation/client";
import {
  CONVERSATION_MAX_MESSAGE_CHARS, CONVERSATION_MAX_TURNS, type ConversationCorrection, type ConversationLine,
} from "@/lib/conversation/contract";
import { AiContext } from "./ai-context";
import { keepInView } from "./keep-in-view";
import { MixedText } from "./MixedText";
import { FIELD, fieldToneClass } from "./tone";

const ENTRY = "คุยต่อกับ AI";
const NOTE = "ฝึกคุยกับ AI เท่านั้น AI อาจผิดได้ ไม่นับคะแนน";
const START = "พิมพ์ประโยคแรกเป็นภาษาอังกฤษเพื่อเริ่มคุย AI จะเป็นคู่สนทนาในฉากเดิม";
const TYPING = "AI กำลังพิมพ์…";
const CLOSING = "จบการคุยกับ AI แล้ว กด ถัดไป เพื่อทำข้อต่อไป";
const TIPS = "ข้อแนะนำจาก AI";
/** The quiet character counter shows from here on. */
const COUNT_FROM = CONVERSATION_MAX_MESSAGE_CHARS - 50;

type Entry =
  | { role: "learner"; text: string }
  | { role: "ai"; text: string; th: string; correction: ConversationCorrection | null };
type Phase = "closed" | "open" | "ended" | "failed";
type Problem = { code: ChatProblem; retryAfterSeconds?: number };
type Focus = "field" | "end" | "error" | null;

/** At most the contract's message length, never ending on half of a surrogate pair (an emoji cut in two). */
function cutAtLimit(text: string): string {
  if (text.length <= CONVERSATION_MAX_MESSAGE_CHARS) return text;
  const cut = text.slice(0, CONVERSATION_MAX_MESSAGE_CHARS);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

export function AiChat({ exerciseId, ready }: { exerciseId: string; ready: boolean }) {
  const ai = useContext(AiContext).conversation;
  const [phase, setPhase] = useState<Phase>("closed");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [turnsLeft, setTurnsLeft] = useState(CONVERSATION_MAX_TURNS);
  const [tips, setTips] = useState<string[]>([]);
  const [live, setLive] = useState<{ th: string; en?: string }>({ th: "" });
  const inFlight = useRef(false); // set in the same tick as the tap: a double tap or Enter + tap sends once
  const over = useRef(false); // nothing more can be sent
  const controller = useRef<AbortController | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  const endLine = useRef<HTMLParagraphElement>(null);
  const errorLine = useRef<HTMLParagraphElement>(null);
  const focusNext = useRef<Focus>(null);

  useEffect(() => () => controller.current?.abort(), []);
  // focus is moved only after the render that drew its target, and only when it was asked for
  useEffect(() => {
    const target = focusNext.current;
    if (target === null) return;
    focusNext.current = null;
    const el = target === "field" ? field.current : target === "end" ? endLine.current : errorLine.current;
    el?.focus({ preventScroll: true });
  });
  // a new message: show it (the bottom of the chat above the player's bar and the keyboard) without moving focus
  useEffect(() => {
    if (entries.length > 0) keepInView(tail.current);
  }, [entries.length]);

  if (!ai || !ready) return null;

  /** Focus is ours to move only when it is in the chat already, or nowhere (a removed control dropped it on <body>). */
  const focusIsOurs = () => {
    const a = document.activeElement;
    return a === null || a === document.body || (root.current?.contains(a) ?? false);
  };
  const end = (moveFocus: boolean) => {
    over.current = true;
    setPhase("ended");
    focusNext.current = moveFocus ? "end" : null;
  };
  const fail = (p: Problem, moveFocus: boolean) => {
    const final = !chatCanRetry(p.code);
    if (final) {
      over.current = true;
      setPhase("failed");
    }
    setProblem(p);
    setLive({ th: chatProblemText(p.code, p.retryAfterSeconds) });
    focusNext.current = moveFocus ? (final ? "error" : "field") : null;
  };

  function open() {
    setPhase("open");
    focusNext.current = "field";
  }

  async function send() {
    if (!ai || inFlight.current || over.current) return;
    const text = draft.trim();
    if (text === "") return;
    setProblem(null);
    if (!ai.online()) return fail({ code: "offline" }, focusIsOurs());
    const history: ConversationLine[] = entries.map((e) => ({ role: e.role, text: e.text }));
    const built = buildConversationRequest(exerciseId, history, text);
    if (!built.ok) return built.code === "conversation_over" ? end(focusIsOurs()) : fail({ code: built.code }, focusIsOurs());
    inFlight.current = true;
    const c = new AbortController();
    controller.current = c;
    setLoading(true);
    setLive({ th: "AI กำลังพิมพ์" });
    const outcome = await ai.send(built.request, c.signal);
    if (c.signal.aborted) return; // the step went away: nothing to draw, nothing to announce
    inFlight.current = false;
    controller.current = null;
    setLoading(false);
    const moveFocus = focusIsOurs();
    if (outcome.kind === "error") {
      if (outcome.code === "conversation_over") return end(moveFocus);
      return fail({ code: outcome.code, retryAfterSeconds: outcome.retryAfterSeconds }, moveFocus);
    }
    const t = outcome.turn;
    setEntries((e) => [...e, { role: "learner", text }, { role: "ai", text: t.reply, th: t.replyTh, correction: t.correction }]);
    setDraft("");
    setTurnsLeft(t.turnsLeft);
    setLive({ th: "AI ตอบ", en: t.reply });
    if (t.done || t.turnsLeft <= 0) {
      setTips(t.tipsTh);
      end(moveFocus);
    } else {
      focusNext.current = moveFocus ? "field" : null;
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return; // 229: Safari's IME Enter
    e.preventDefault();
    if (e.repeat) return; // a held key: every send (a paid call) needs its own key press
    void send();
  };

  const errorText = problem ? chatProblemText(problem.code, problem.retryAfterSeconds) : "";

  return (
    <div ref={root} data-testid="ai-chat" className="flex flex-col gap-3">
      {phase === "closed" ? (
        <button type="button" onClick={open} className={buttonClass("secondary")}>
          {/* one flex item: a flex button would drop the spaces around the lang="en" span ("คุยต่อกับAI") */}
          <span><MixedText text={ENTRY} /></span>
        </button>
      ) : (
        <>
          {entries.length === 0 && phase === "open" ? <p className="text-sm leading-relaxed text-muted"><MixedText text={START} /></p> : null}
          <Transcript entries={entries} />
          <div ref={tail} className="flex flex-col gap-3">
            {loading ? <p className="text-sm leading-relaxed text-muted"><MixedText text={TYPING} /></p> : null}
            {problem ? (
              <p ref={errorLine} tabIndex={-1} data-testid="ai-chat-error" className="text-base leading-relaxed text-fg focus:outline-none">
                <MixedText text={errorText} />
              </p>
            ) : null}
            {phase === "open" ? (
              <>
                <p className="text-sm leading-relaxed text-muted">{`เหลืออีก ${turnsLeft} รอบ`}</p>
                <form className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
                  <textarea
                    ref={field} rows={2} lang="en" aria-label="ข้อความถึง AI" value={draft} readOnly={loading} aria-busy={loading}
                    maxLength={CONVERSATION_MAX_MESSAGE_CHARS} enterKeyHint="send" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false}
                    onChange={(e) => setDraft(cutAtLimit(e.target.value))} onKeyDown={onKeyDown}
                    className={`${FIELD} ${fieldToneClass("idle")} resize-none leading-normal`}
                  />
                  <button type="submit" disabled={loading || draft.trim() === ""} className={buttonClass("secondary", "px-5 disabled:text-muted")}>
                    <span>ส่ง</span>
                  </button>
                </form>
                {draft.length >= COUNT_FROM ? (
                  <p data-testid="ai-chat-count" className="text-sm leading-relaxed text-muted">{`${draft.length}/${CONVERSATION_MAX_MESSAGE_CHARS}`}</p>
                ) : null}
              </>
            ) : null}
            {phase === "ended" ? (
              <>
                {tips.length > 0 ? (
                  <div className="flex flex-col gap-2 rounded-[20px] bg-card p-5">
                    <p className="text-base leading-normal font-bold text-fg"><MixedText text={TIPS} /></p>
                    <ul aria-label={TIPS} className="flex list-disc flex-col gap-1 pl-5 text-base leading-relaxed text-fg">
                      {tips.map((tip, i) => <li key={i}><MixedText text={tip} /></li>)}
                    </ul>
                  </div>
                ) : null}
                <p ref={endLine} tabIndex={-1} data-testid="ai-chat-end" className="text-base leading-relaxed text-fg focus:outline-none">
                  <MixedText text={CLOSING} />
                </p>
              </>
            ) : null}
          </div>
        </>
      )}
      <p className="text-sm leading-relaxed text-muted"><MixedText text={NOTE} /></p>
      <p data-testid="ai-chat-live" aria-live="polite" className="sr-only">
        <MixedText text={live.th} />
        {live.en ? <> <span lang="en">{live.en}</span></> : null}
      </p>
    </div>
  );
}

/** What the device voice is checked with, once per chat (a fixed line: the replies are not known yet). */
const VOICE_SAMPLE = "Hello.";

/**
 * The transcript. Mounted when the chat opens, so the device voice (the free one, never paid TTS) is checked once then,
 * not before (a closed chat does nothing) and not once per bubble. The list only grows, so index keys keep every earlier
 * bubble (and a voice it is playing) mounted when a reply arrives. Unmounting (leaving the step) stops the voice.
 */
function Transcript({ entries }: { entries: Entry[] }) {
  const audio = useExerciseAudio(VOICE_SAMPLE);
  if (entries.length === 0) return null;
  return (
    <ol aria-label="คุยกับ AI" className="flex min-w-0 flex-col gap-3 break-words">
      {entries.map((e, i) => (e.role === "learner" ? <LearnerLine key={i} text={e.text} /> : <AiLine key={i} entry={e} audio={audio} />))}
    </ol>
  );
}

function LearnerLine({ text }: { text: string }) {
  return (
    <li className="ml-8 flex flex-col gap-1 rounded-[20px] bg-surface px-4 py-3">
      <p className="text-sm font-medium text-muted">คุณ</p>
      <p lang="en" className="text-[17px] leading-[1.4] text-fg">{text}</p>
    </li>
  );
}

/** The AI's line: English (with ฟัง/ฟังช้า from the device voice), its Thai gloss, and at most one gentle correction of the learner's last line (advice, not a mark). */
function AiLine({ entry, audio }: { entry: Extract<Entry, { role: "ai" }>; audio: ExerciseAudio }) {
  const c = entry.correction;
  return (
    <li className="mr-8 flex flex-col gap-1 rounded-[20px] bg-card px-4 py-3">
      <p className="text-sm font-medium text-muted"><span lang="en">AI</span></p>
      <p lang="en" className="text-[17px] leading-[1.4] text-fg">{entry.text}</p>
      {/* the English reply only, on a tap only (never auto-played); no wrapper at all without a voice, so no gap */}
      {audio.unavailable ? null : <span className="mt-1 self-start"><PlayButtons audio={audio} text={entry.text} named /></span>}
      {entry.th.trim() !== "" ? <p className="text-sm leading-relaxed text-muted"><MixedText text={entry.th} /></p> : null}
      {c ? (
        <div data-testid="ai-chat-correction" className="mt-2 flex flex-col gap-1">
          <p className="text-sm font-medium text-muted">ลองพูดแบบนี้ดู</p>
          <p className="text-base leading-relaxed text-fg">
            <span lang="en">{c.original}</span>
            <span aria-hidden="true"> → </span>
            <span className="sr-only"> ลองเปลี่ยนเป็น </span>
            {c.fix === "" ? <span>(ตัดออก)</span> : <span lang="en" className="font-semibold">{c.fix}</span>}
          </p>
          <p className="text-sm leading-relaxed text-muted"><MixedText text={c.explainTh} /></p>
        </div>
      ) : null}
    </li>
  );
}
