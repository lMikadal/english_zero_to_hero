"use client";
// "ให้ AI ตรวจ" under a writing exercise (docs/plans/ai-plan.md D1, D2, D5, 2, 3.6, 3.9; PR 6). ADVICE ONLY: it never
// calls onAnswer and never touches the score, weak points, the bar, ถัดไป or the offline queue.
// - Exists only when the server says the feature is on: the page computes writingFeedbackAvailable() and the player
//   provides AiWritingContext; no provider = renders nothing (the screen is exactly what it was before PR 6).
// - Shown after the exercise's own answer is saved (`ready`), so it never replaces the app's own checking.
// - One request at a time; aborted when the step goes away; offline it sends nothing. Every tap costs the owner money, so
//   after a result (or an error that trying again cannot fix) the button is gone until the text changes.
// - Every string from the model is rendered as React text (escaped), never as HTML (plan 3.9).
import { createContext, useContext, useEffect, useRef, useState, type Ref } from "react";
import { buttonClass } from "@/components/ui/button-styles";
import type { WritingFeedback, WritingError } from "@/lib/ai/writing/schema";
import {
  buildFeedbackRequest, canRetry, postWritingFeedback, problemText, type FeedbackProblem, type SendWritingFeedback,
} from "@/lib/writing-feedback/client";
import { MixedText } from "./MixedText";

export type AiWriting = { send: SendWritingFeedback; online(): boolean };

/** null (the default) = the feature is off: no button. The player provides `liveAiWriting()` when the page's flag is on. */
export const AiWritingContext = createContext<AiWriting | null>(null);

/** The real thing: fetch to the route, and the browser's idea of being online. */
export const liveAiWriting = (): AiWriting => ({ send: postWritingFeedback(), online: () => navigator.onLine });

const NOTE = "คำแนะนำจาก AI อาจผิดได้ ไม่นับคะแนน";
const NOT_CHECKED_WHY: Record<string, string> = {
  empty: "ไม่มีข้อความให้ตรวจ",
  not_english: "ข้อความไม่ใช่ภาษาอังกฤษ",
  inappropriate: "ข้อความมีคำที่ไม่เหมาะสม",
};
const TYPE_TH: Record<WritingError["type"], string> = {
  grammar: "ไวยากรณ์",
  spelling: "การสะกด",
  word_choice: "การเลือกคำ",
  word_order: "ลำดับคำ",
  punctuation: "เครื่องหมายและตัวพิมพ์ใหญ่",
  missing_word: "คำที่ขาด",
  extra_word: "คำเกิน",
};

export function verdictLine(f: WritingFeedback): string {
  switch (f.verdict) {
    case "correct": return "AI ไม่พบจุดที่ต้องแก้";
    case "minor_errors": return "มีจุดเล็กๆ ที่ควรแก้";
    case "needs_work": return "มีจุดที่ควรแก้";
    default: return `AI ตรวจข้อความนี้ไม่ได้: ${NOT_CHECKED_WHY[f.inputIssue] ?? "ลองเขียนใหม่"}`;
  }
}

type Problem = { code: FeedbackProblem; retryAfterSeconds?: number; forText: string };

export function AiFeedback({ exerciseId, text, ready }: { exerciseId: string; text: string; ready: boolean }) {
  const ai = useContext(AiWritingContext);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ feedback: WritingFeedback; forText: string } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [live, setLive] = useState("");
  const inFlight = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const block = useRef<HTMLElement>(null);
  const focusResult = useRef(false); // set when the focused button goes away with the result
  const errorLine = useRef<HTMLParagraphElement>(null);
  const focusError = useRef(false); // set when the focused button goes away with an error trying again cannot fix

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!focusResult.current) return;
    focusResult.current = false;
    block.current?.focus({ preventScroll: true });
  }, [result]);
  useEffect(() => {
    if (!focusError.current) return;
    focusError.current = false;
    errorLine.current?.focus({ preventScroll: true });
  }, [problem]);

  const trimmed = text.trim();
  if (!ai || !ready || trimmed === "") return null;

  const fail = (p: Problem) => {
    setProblem(p);
    setLive(problemText(p.code, p.retryAfterSeconds));
  };

  async function ask() {
    if (!ai || inFlight.current) return;
    setProblem(null);
    if (!ai.online()) return fail({ code: "offline", forText: trimmed });
    const built = buildFeedbackRequest(exerciseId, trimmed);
    if (!built.ok) return fail({ code: built.code, forText: trimmed });
    inFlight.current = true;
    const c = new AbortController();
    controller.current = c;
    setLoading(true);
    setLive("กำลังตรวจ");
    const outcome = await ai.send(built.request, c.signal);
    if (c.signal.aborted) return; // the step went away: nothing to draw, nothing to announce
    inFlight.current = false;
    controller.current = null;
    // the button is about to go (result, or an error trying again cannot fix): keep focus off <body>
    const hadFocus = document.activeElement === button.current;
    setLoading(false);
    if (outcome.kind === "ok") {
      setResult({ feedback: outcome.feedback, forText: trimmed });
      setLive(verdictLine(outcome.feedback));
      focusResult.current = hadFocus;
    } else {
      focusError.current = hadFocus && !canRetry(outcome.code);
      fail({ code: outcome.code, retryAfterSeconds: outcome.retryAfterSeconds, forText: trimmed });
    }
  }

  const sameAsResult = result !== null && result.forText === trimmed;
  const shownProblem = problem !== null && problem.forText === trimmed ? problem : null;
  const finalProblem = shownProblem !== null && !canRetry(shownProblem.code);
  const showButton = loading || (!sameAsResult && !finalProblem);
  const label = loading ? "กำลังตรวจ…" : shownProblem ? "ลองใหม่" : "ให้ AI ตรวจ";

  return (
    <div data-testid="ai-feedback" className="flex flex-col gap-3">
      {result && <Result ref={block} feedback={result.feedback} />}
      {shownProblem && (
        <p ref={errorLine} tabIndex={-1} data-testid="ai-error" className="text-base leading-relaxed text-fg focus:outline-none">
          <MixedText text={problemText(shownProblem.code, shownProblem.retryAfterSeconds)} />
        </p>
      )}
      {showButton && (
        <button ref={button} type="button" disabled={loading} onClick={() => void ask()} className={buttonClass("secondary", "disabled:text-muted")}>
          {/* one flex item: a flex button would drop the spaces around the lang="en" span ("ให้AIตรวจ") */}
          <span><MixedText text={label} /></span>
        </button>
      )}
      <p className="text-sm leading-relaxed text-muted"><MixedText text={NOTE} /></p>
      <p data-testid="ai-live" aria-live="polite" className="sr-only"><MixedText text={live} /></p>
    </div>
  );
}

/** The result: one 20px block on the card colour (ui-v3: content blocks have no border; the rows inside are split by hairlines). */
function Result({ feedback: f, ref }: { feedback: WritingFeedback; ref: Ref<HTMLElement> }) {
  const checked = f.verdict !== "not_checked";
  const showCorrected = (f.verdict === "minor_errors" || f.verdict === "needs_work") && f.corrected.trim() !== "";
  return (
    <section ref={ref} tabIndex={-1} aria-label="ผลตรวจจาก AI" className="flex min-w-0 flex-col gap-3 break-words rounded-[20px] bg-card p-5 outline-none">
      <p className="text-lg leading-normal font-bold text-fg"><MixedText text={verdictLine(f)} /></p>
      {checked && f.inputIssue === "off_topic" && <p className="text-sm leading-relaxed text-muted">คำตอบนี้ไม่ค่อยตรงกับโจทย์</p>}
      {showCorrected && (
        <div className="flex flex-col gap-1">
          <p className="text-sm leading-relaxed text-muted">ประโยคที่แก้แล้ว</p>
          <p lang="en" className="text-base leading-relaxed text-fg">{f.corrected}</p>
        </div>
      )}
      {f.errors.length > 0 && (
        <ul aria-label="จุดที่ควรแก้" className="flex flex-col divide-y divide-line">
          {f.errors.map((e, i) => (
            <li key={i} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
              <p className="text-base leading-relaxed text-fg">
                <span lang="en" className="text-muted line-through">{e.original}</span>
                <span aria-hidden="true"> → </span>
                <span className="sr-only"> แก้เป็น </span>
                {e.fix === "" ? <span>(ตัดออก)</span> : <span lang="en" className="font-semibold">{e.fix}</span>}
              </p>
              <p className="text-sm leading-relaxed text-muted">
                {TYPE_TH[e.type]}: <MixedText text={e.explainTh} />
              </p>
            </li>
          ))}
        </ul>
      )}
      {f.praiseTh.trim() !== "" && <p className="text-base leading-relaxed text-fg"><MixedText text={f.praiseTh} /></p>}
    </section>
  );
}
