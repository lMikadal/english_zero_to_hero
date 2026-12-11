// The pieces of the ui-v3 home page (design/ui-v3/README.md "ระบบ"): a block is the card colour with the 20px radius and no
// border; things you tap have the 12px radius; rows inside a block are split by a line (one of the four allowed borders).
import Link from "next/link";
import type { ReactNode } from "react";

export const PRIMARY_BUTTON =
  "flex min-h-12 w-full items-center justify-center rounded-xl bg-accent px-4 py-3 text-center text-base leading-normal font-semibold text-on-accent";
/** The next lesson once today's is done: there but not urging (an outline, the first allowed border). */
export const SECONDARY_BUTTON =
  "flex min-h-12 w-full items-center justify-center rounded-xl border border-line px-4 py-3 text-center text-base leading-normal font-semibold text-fg";

export function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="flex flex-col gap-4 rounded-[20px] bg-card p-5">
      {children}
    </section>
  );
}

/** The rows at the foot of a block, edge to edge, under a line. Renders nothing when every row is absent. */
export function BlockRows({ children }: { children: ReactNode[] }) {
  if (children.every((c) => c === null || c === false || c === undefined)) return null;
  return <div className="-mx-5 -mb-5 flex flex-col divide-y divide-line border-t border-line">{children}</div>;
}

export function Chevron() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="m9.5 6 6 6-6 6" />
    </svg>
  );
}

/** A row inside a block: an icon, what it opens, and a short note at the end. */
export function BlockRow({ href, icon, end, children }: { href: string; icon?: ReactNode; end?: string; children: ReactNode }) {
  return (
    <Link href={href} className="flex min-h-14 items-center gap-3 px-5 py-2.5 text-base leading-normal text-fg">
      {icon}
      <span className="min-w-0 flex-1">{children}</span>{" "}
      <span className="flex shrink-0 items-center gap-1 text-sm leading-[1.6] text-muted">
        {end}
        <Chevron />
      </span>
    </Link>
  );
}

/** A quiet row with no box (the level row of the mockup): grey words, the value in the text colour. */
export function QuietLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="flex min-h-11 items-center justify-between gap-3 text-sm leading-[1.6] text-muted">
      <span className="min-w-0">{children}</span>
      <Chevron />
    </Link>
  );
}

/** ✓ in a green ring: "done" is a result, so it may carry the good colour and its border. */
export function DoneMark({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-base leading-normal font-semibold text-good-fg">
      <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-good text-[15px]">
        ✓
      </span>
      <span>{children}</span>
    </p>
  );
}

const ICON = "size-6 shrink-0";
const SMALL = "size-5 shrink-0";
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const CardsIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={`${ICON} text-muted`} {...stroke}>
    <rect x="4" y="6.5" width="12" height="14" rx="2" />
    <path d="M8 3.5h10a2 2 0 0 1 2 2v12" />
  </svg>
);
export const SummaryIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={`${ICON} text-muted`} {...stroke}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 3.5V12h8.5" />
  </svg>
);
export const ClockIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={SMALL} {...stroke}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);
export const StepsIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={SMALL} {...stroke}>
    <path d="M4 19.5h5v-5h5v-5h6" />
  </svg>
);
export const CalendarIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={`${ICON} text-muted`} {...stroke}>
    <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
    <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
  </svg>
);
