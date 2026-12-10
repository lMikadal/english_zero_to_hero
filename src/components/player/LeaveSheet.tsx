"use client";
import Link from "next/link";
import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { buttonClass } from "@/components/ui/button-styles";
import type { LeaveAsk } from "./leave";

/**
 * The "leave?" sheet of the player's × (design/ui-v3/mockups/lesson-exit.html): a modal dialog at the bottom of the screen.
 * Staying is the main action and takes focus; leaving is a link home (client-side, so the answer queue keeps sending).
 * Escape and a tap on the backdrop close it; Tab stays inside. The caller puts focus back on × when it closes.
 */
export function LeaveSheet({ ask, onClose }: { ask: LeaveAsk; onClose(): void }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const stay = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    stay.current?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== "Tab") return;
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>("button, a[href]") ?? []);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-50" onKeyDown={onKeyDown}>
      <div data-testid="leave-backdrop" aria-hidden="true" className="absolute inset-0 bg-bg/70" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-d`}
        className="leave-sheet-in absolute inset-x-0 bottom-0 mx-auto flex max-w-md flex-col gap-4 rounded-t-[20px] border-t border-line bg-card px-5 pt-6 pb-[max(1.75rem,env(safe-area-inset-bottom))]"
      >
        <h2 id={`${id}-t`} className="text-[22px] leading-snug font-bold">{ask.title}</h2>
        <p id={`${id}-d`} className="text-base leading-relaxed text-muted">{ask.text}</p>
        <div className="flex flex-col gap-3">
          <button ref={stay} type="button" onClick={onClose} className={buttonClass("primary")}>{ask.stay}</button>
          <Link href="/" className={buttonClass("secondary")}>{ask.leave}</Link>
        </div>
      </div>
    </div>
  );
}
