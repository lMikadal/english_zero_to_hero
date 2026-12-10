"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode, type Ref } from "react";
import { CheckSlotContext } from "@/components/exercises/ui/CheckButton";
import type { LeaveAsk } from "./leave";
import { LeaveSheet } from "./LeaveSheet";

/** How the answered bar looks: tinted for a right or wrong answer; absent = no right or wrong to show (saved, self-rated). */
export type BarTone = "good" | "bad";

const BAR: Record<BarTone | "plain" | "none", string> = {
  // ui-v3 (design/ui-v3/mockups/lesson-correct.html, lesson-wrong.html): the whole bar says right or wrong, and slides up
  good: "feedback-bar-in rounded-t-[20px] border-t-2 border-good bg-good-soft pt-5",
  bad: "feedback-bar-in rounded-t-[20px] border-t-2 border-bad bg-bad-soft pt-5",
  plain: "border-t border-line bg-card pt-3.5",
  none: "bg-bg",
};

/**
 * The frame every player step sits in: the header (the way out, section title, "ข้อ x / n", progress bar), the step itself and the sticky
 * bottom bar. Shared by the lesson, checkpoint and drill players so they cannot drift apart. It knows nothing about answers:
 * the player decides what the bar shows (`bar`), whether it looks "answered" (`answered`) and in which tone (`tone`), and
 * whether × asks first (`leave`). Its only state is whether that sheet is open.
 */
export function PlayerFrame({
  headingRef, title, x, total, badge, modeLabel, note, answered, tone, leave, bar, children,
}: {
  headingRef: Ref<HTMLHeadingElement>;
  /** Section title in Thai. */
  title: string;
  x: number;
  total: number;
  /** Pill above the heading (the replay mode label). Mark it aria-hidden and pass its text as `modeLabel`. */
  badge?: ReactNode;
  /** Read out at the start of the heading, which takes focus on every step, so a screen reader hears the mode each time. */
  modeLabel?: string;
  /** One line under the progress bar (the retry round label). */
  note?: ReactNode;
  /** The step has a recorded answer: the bar becomes a panel with a top border (card-coloured, or tinted by `tone`). */
  answered: boolean;
  /** The recorded answer was right (good) or wrong (bad). Leave it out when the answer has no right or wrong. */
  tone?: BarTone;
  /** Something was answered in this session: × opens this "leave?" sheet instead of leaving at once. */
  leave?: LeaveAsk;
  bar: ReactNode;
  children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  // The bar's place for the exercise's check button (CheckSlotContext). Set when the bar mounts, before the first paint.
  const [checkSlot, setCheckSlot] = useState<HTMLDivElement | null>(null);
  const exit = useRef<HTMLAnchorElement>(null);
  const refocus = useRef(false);
  const onExit = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!leave) return; // nothing to lose: leave at once
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // a new tab or window: the browser's business
    e.preventDefault();
    setAsking(true);
  };
  const close = useCallback(() => {
    refocus.current = true;
    setAsking(false);
  }, []);
  // After the render that takes `inert` off the page: while it is on, × cannot take focus.
  useEffect(() => {
    if (asking || !refocus.current) return;
    refocus.current = false;
    exit.current?.focus();
  }, [asking]);
  const look = !answered ? "none" : tone ?? "plain";

  return (
    <>
      <main inert={asking} className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-5 pt-4">
        <header className="flex flex-col gap-2.5">
          {badge}
          {/* The way out: an installed home-screen app has no browser back button. Client-side navigation, so the shared
              answer queue keeps sending what was answered. */}
          <div className="flex items-center gap-2">
            <Link ref={exit} href="/" onClick={onExit} aria-label="ออก กลับหน้าแรก" className="-ml-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-xl text-muted">
              <span aria-hidden="true">×</span>
            </Link>
            <h2 ref={headingRef} tabIndex={-1} className="flex min-w-0 flex-1 items-center justify-between text-[13px] font-normal text-muted outline-none">
              {modeLabel && <span className="sr-only">{modeLabel}, </span>}
              <span className="font-medium">{title}</span>
              <span>ข้อ {x} / {total}</span>
            </h2>
          </div>
          {/* 8px (ui-v3); its width change moves smoothly unless reduced motion is asked for (.progress-fill, globals.css) */}
          <div className="h-2 overflow-hidden rounded-full bg-line" aria-hidden>
            <div className="progress-fill h-2 rounded-full bg-accent" style={{ width: `${(x / total) * 100}%` }} />
          </div>
          {note}
        </header>

        <CheckSlotContext.Provider value={checkSlot}>{children}</CheckSlotContext.Provider>

        {/* Sticky bottom bar: ตรวจคำตอบ before the answer, then the feedback and ถัดไป, stay on screen however long the
            exercise is. It is in the flow after the step, so the end of the step is never under it. mt-auto keeps it at the
            bottom of a short page. Only one primary action is shown at a time (guard: LessonPlayer.one-action.test.tsx). */}
        <div
          data-testid="action-bar"
          data-action-bar=""
          className={`sticky bottom-0 mt-auto -mx-5 flex flex-col gap-3 px-5 ${BAR[look]} pb-[max(1.5rem,env(safe-area-inset-bottom))]`}
        >
          {bar}
          {/* the exercise's check button is drawn here (CheckButton portal); `contents`: no box, so no gap while it is empty */}
          <div ref={setCheckSlot} className="contents" />
        </div>
      </main>
      {asking && leave && <LeaveSheet ask={leave} onClose={close} />}
    </>
  );
}
