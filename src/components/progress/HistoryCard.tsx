// The shell every history section of /progress shares: a titled card, one sentence on what it shows, and either the
// chart or an honest empty state (never a chart of zeros that looks like data).
import { percentShown } from "@/components/checkpoint/view";
import { useId, type ReactNode } from "react";
import { thaiDate } from "@/components/player/LessonSummary";

export const count = (n: number) => n.toLocaleString("en-US");
/** Rounded down like every score the learner reads (percentShown): 69.9% is "69%". */
export const percent = (fraction: number) => `${percentShown(fraction)}%`;
export { thaiDate };

export function HistoryCard({ title, description, empty, children }: { title: string; description: string; empty: string | null; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-5">
      <h2 id={id} className="text-base font-semibold">{title}</h2>
      <p className="text-sm text-muted">{description}</p>
      {empty !== null ? <p className="text-[15px] text-muted">{empty}</p> : children}
    </section>
  );
}

/** The first and the last week under a chart, in HTML so they stay readable at 360px. */
export function WeekRange({ first }: { first: string }) {
  return (
    <div aria-hidden="true" className="flex justify-between gap-3 text-sm text-muted">
      <span>{thaiDate(first)}</span>
      <span>สัปดาห์นี้</span>
    </div>
  );
}

/** The exact values of a chart for screen readers (and for anyone who turns styles off). */
export function DataTable({ caption, head, rows }: { caption: string; head: readonly string[]; rows: readonly (readonly string[])[] }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} scope="col">{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r[0]}>
            <th scope="row">{r[0]}</th>
            {r.slice(1).map((c, i) => (
              <td key={i}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
