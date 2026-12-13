"use client";
import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { buttonClass } from "@/components/ui/button-styles";
import type { LeaveAsk } from "./leave";

/**
 * The "leave?" sheet of the player's × (design/ui-v3/mockups/lesson-exit.html): a modal dialog at the bottom of the screen.
 * Staying is the main action and takes focus; leaving is a link home (client-side, so the answer queue keeps sending).
 * Escape and a tap on the backdrop close it; Tab stays inside; the page behind does not scroll. The caller puts focus back on ×.
 */
export function LeaveSheet({ ask, onClose }: { ask: LeaveAsk; onClose(): void }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const stay = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    stay.current?.focus();
  }, []);

  // Keys are heard on the document: a tap on the sheet's text moves focus to the page, and Escape and Tab must still work.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
      const inside = panel.current?.contains(document.activeElement) ?? false;
      if (!inside || (!e.shiftKey && document.activeElement === last)) {
        e.preventDefault();
        (e.shiftKey && !inside ? last : first).focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // `inert` on the page stops taps and focus, not scrolling: hold the page still while the sheet is open.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50">
      <div data-testid="leave-backdrop" aria-hidden="true" className="absolute inset-0 touch-none bg-bg/70" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-d`}
        className="leave-sheet-in absolute inset-x-0 bottom-0 mx-auto flex max-w-md flex-col gap-4 rounded-t-[20px] border-t border-line bg-card px-5 pt-6 pb-[max(1.75rem,env(safe-area-inset-bottom))]"
      >
        <h2 id={`${id}-t`} className="text-[22px] leading-[1.4] font-bold">{ask.title}</h2>
        <p id={`${id}-d`} className="text-base leading-relaxed text-muted">{ask.text}</p>
        <div className="flex flex-col gap-3">
          <button ref={stay} type="button" onClick={onClose} className={buttonClass("primary")}>{ask.stay}</button>
          <Link href="/" className={buttonClass("secondary")}>{ask.leave}</Link>
        </div>
      </div>
    </div>
  );
}
