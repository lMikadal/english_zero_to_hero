import Link from "next/link";
import type { ReactNode, Ref } from "react";

/**
 * The frame every player step sits in: the header (the way out, section title, "ข้อ x / n", progress bar), the step itself and the sticky
 * bottom bar. Shared by the lesson player and the checkpoint player so the two cannot drift apart. It holds no state and
 * knows nothing about answers: the player decides what the bar shows (`bar`) and whether it looks "answered" (`answered`).
 */
export function PlayerFrame({
  headingRef, title, x, total, badge, modeLabel, note, answered, bar, children,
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
  /** The step has a recorded answer: the bar becomes a card-coloured panel with a top border. */
  answered: boolean;
  bar: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-5 pt-4">
      <header className="flex flex-col gap-2.5">
        {badge}
        {/* The way out: an installed home-screen app has no browser back button. Client-side navigation, so the shared
            answer queue keeps sending what was answered. */}
        <div className="flex items-center gap-2">
          <Link href="/" aria-label="ออก กลับหน้าแรก" className="-ml-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-xl text-muted">
            <span aria-hidden="true">×</span>
          </Link>
          <h2 ref={headingRef} tabIndex={-1} className="flex min-w-0 flex-1 items-center justify-between text-[13px] font-normal text-muted outline-none">
            {modeLabel && <span className="sr-only">{modeLabel}, </span>}
            <span className="font-medium">{title}</span>
            <span>ข้อ {x} / {total}</span>
          </h2>
        </div>
        <div className="h-1 rounded-full bg-line" aria-hidden>
          <div className="h-1 rounded-full bg-accent" style={{ width: `${(x / total) * 100}%` }} />
        </div>
        {note}
      </header>

      {children}

      {/* Sticky bottom bar: the feedback and ถัดไป stay on screen however long the exercise is. mt-auto keeps it at
          the bottom of a short page. Only one primary action is shown at a time (guard: LessonPlayer.one-action.test.tsx). */}
      <div
        data-testid="action-bar"
        className={`sticky bottom-0 mt-auto -mx-5 flex flex-col gap-3 px-5 ${
          answered ? "border-t border-line bg-card pt-3.5" : "bg-bg"
        } pb-[max(1.5rem,env(safe-area-inset-bottom))]`}
      >
        {bar}
      </div>
    </main>
  );
}
