// The pieces of the ui-v3 finish screens (design/ui-v3/mockups/complete-b.html, practice-done.html; owner chose variant B):
// the score ring, the quiet ✓ when there is no score, the streak in two lines, and the note boxes. Colours are tokens only,
// blocks have the 20px radius and no border (design/ui-v3/README.md "ระบบ").
import type { ReactNode } from "react";

const R = 58;
/** The ring's length (2πr): the arc is one dash of this length, pushed back by the part not scored. */
export const RING_LENGTH = Number((2 * Math.PI * R).toFixed(2));

/**
 * The score as a ring with the number inside. The number and its label are real text, read as one line ("คะแนนบทเรียน 80%");
 * the label comes first in the DOM and is shown under the number (flex-col-reverse). The drawing is decoration (aria-hidden).
 * The arc's final state is set inline, so with reduced motion it is what shows; `.score-ring-draw` (globals.css, only under
 * prefers-reduced-motion: no-preference) draws it in once from empty. `percent` is already rounded down (percentShown).
 */
export function ScoreRing({ percent, label }: { percent: number; label: string }) {
  const offset = RING_LENGTH * (1 - Math.min(100, Math.max(0, percent)) / 100);
  return (
    <div className="relative grid size-[136px] shrink-0 place-items-center">
      <svg aria-hidden="true" viewBox="0 0 136 136" fill="none" className="absolute inset-0 size-full -rotate-90">
        <circle cx="68" cy="68" r={R} className="stroke-line" strokeWidth="8" />
        {percent > 0 && (
          <circle
            data-arc=""
            cx="68"
            cy="68"
            r={R}
            className="score-ring-draw stroke-accent"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={RING_LENGTH}
            style={{ strokeDashoffset: offset, ["--ring-len" as string]: RING_LENGTH }}
          />
        )}
      </svg>
      <p data-testid="score" className="relative flex flex-col-reverse items-center text-center">
        <span className="text-sm leading-[1.6] text-muted">{label}</span>{" "}
        <span className="text-[36px] leading-[1.4] font-bold whitespace-nowrap">{percent}%</span>
      </p>
    </div>
  );
}

/** ✓ in a green ring when there is no score to draw ("done" is a result, so it may carry the good colour and its border). */
export function DoneTick() {
  return (
    <span aria-hidden="true" className="grid size-16 place-items-center rounded-full border-2 border-good text-[28px] leading-[1.4] font-bold text-good-fg">
      ✓
    </span>
  );
}

/** The streak large, the longest one under it (each number kept on one line with its unit). */
export function StreakLine({ current, longest }: { current: number; longest: number }) {
  return (
    <div className="flex flex-col items-center text-center">
      <p className="text-[22px] leading-[1.4] font-bold whitespace-nowrap">สตรีค {current} วัน</p>
      <p className="text-sm leading-[1.6] whitespace-nowrap text-muted">นานที่สุด {longest} วัน</p>
    </div>
  );
}

/** The head of a finish screen: the ring (or ✓), the h1, then what is said under it. */
export function FinishHead({ ring, title, children }: { ring: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      {ring}
      <h1 className="text-[22px] leading-[1.4] font-bold break-words">{title}</h1>
      {children}
    </div>
  );
}

/** Notes under the head: a soft block with the 20px radius and no border. */
export const NOTE_HINT = "rounded-[20px] bg-hint-soft px-4 py-3 text-sm leading-[1.6] text-hint-fg";
export const NOTE_BAD = "rounded-[20px] bg-bad-soft px-4 py-3 text-sm leading-[1.6] text-bad-fg";
