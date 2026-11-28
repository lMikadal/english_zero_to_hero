import type { TrialStack } from "@/lib/stack/stack";

const TEXT = "text-[10px] font-semibold leading-snug tracking-wide text-hint-fg";
const LOOK = {
  // a thin band across the top edge
  strip: { box: `border-b border-hint/40 bg-hint-soft ${TEXT}`, label: "" },
  // a small tab hanging from the middle of the top edge
  pill: { box: "", label: `flex h-4 items-center rounded-b-md border border-t-0 border-hint/40 bg-hint-soft px-2.5 ${TEXT}` },
} as const;

/**
 * "This is a trial app, the data is not real": on every page of every stack that is not the real app (src/lib/stack/stack.ts),
 * nothing at all on the real one. It lies over the top 16px of the screen, which every page leaves empty (the players' top
 * padding is exactly that), takes no room in the layout (fixed) and no taps (pointer-events off), so a trial stack lays out
 * exactly like the real app. A plain note in the root layout: it is not a live region, so nothing is announced on navigation.
 */
export function TrialMarker({ trial, variant = "strip" }: { trial: TrialStack | null; variant?: keyof typeof LOOK }) {
  if (!trial) return null;
  const look = LOOK[variant];
  return (
    <p role="note" data-testid="trial-marker" className={`pointer-events-none fixed inset-x-0 top-0 z-50 flex h-4 select-none items-center justify-center ${look.box}`}>
      <span className={look.label}>แอปทดลอง{trial.name ? ` (${trial.name})` : ""} · ข้อมูลไม่ใช่ของจริง</span>
    </p>
  );
}
