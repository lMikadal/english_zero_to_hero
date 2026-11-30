/**
 * Self-rated speaking: "พูดได้" / "ยังไม่คล่อง". Never styled right or wrong: it is not graded.
 * "พูดได้" is the accent (primary) button and "ยังไม่คล่อง" the outlined one, as in the design; the chosen one gets a ring.
 * mt-auto puts the pair at the bottom of the step.
 */
import type { Ref } from "react";
import { buttonClass } from "@/components/ui/button-styles";

/** The speaking labels; a self-rating of something else (a written sentence) passes its own pair. */
const SPEAKING = { ok: "พูดได้", unsure: "ยังไม่คล่อง" } as const;

export function SelfRating({
  chosen, locked, onRate, labels = SPEAKING, ref,
}: { chosen: "ok" | "unsure" | null; locked: boolean; onRate(rating: "ok" | "unsure"): void; labels?: { ok: string; unsure: string }; ref?: Ref<HTMLDivElement> }) {
  const button = (r: "ok" | "unsure", label: string) => (
    <button
      type="button"
      disabled={locked}
      aria-pressed={chosen === r}
      onClick={() => onRate(r)}
      className={buttonClass(r !== "ok" ? "secondary" : chosen === r ? "selected" : "primary", chosen === r ? "flex-1 ring-2 ring-ring ring-offset-2 ring-offset-bg" : "flex-1 disabled:opacity-60")}
    >
      {label}
    </button>
  );
  return (
    <div ref={ref} className="mt-auto flex gap-2.5">
      {button("ok", labels.ok)}
      {button("unsure", labels.unsure)}
    </div>
  );
}
