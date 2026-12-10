// The learner's other numbers under today's block (design/ui-v3 home-todo): a quiet strip with no boxes. Cells the page
// could not read are left out, never shown as a made-up number.
import type { ReactNode } from "react";
import { COURSE_DAYS } from "@/lib/progress/config";

export type StripCell = { label: string; value: string };

export function NumbersStrip({ finished, cells, longestStreak, links }: { finished: number; cells: StripCell[]; longestStreak: number; links: ReactNode }) {
  const cols = cells.length === 3 ? "grid-cols-3" : cells.length === 2 ? "grid-cols-2" : "grid-cols-1";
  return (
    <section aria-label="ตัวเลขของคุณ" className="flex flex-col gap-3 px-1">
      <div className="flex flex-col gap-2">
        <p className="text-sm leading-[1.6] text-muted">
          เรียนแล้ว {finished} จาก {COURSE_DAYS} วัน
        </p>
        <div
          role="progressbar"
          aria-label="เรียนแล้ว"
          aria-valuemin={0}
          aria-valuemax={COURSE_DAYS}
          aria-valuenow={finished}
          aria-valuetext={`${finished} จาก ${COURSE_DAYS} วัน`}
          className="h-1 w-full overflow-hidden rounded-full bg-line"
        >
          <div className="h-full min-w-1.5 rounded-full bg-accent" style={{ width: `${(finished / COURSE_DAYS) * 100}%` }} />
        </div>
      </div>
      {/* a line between the cells of one row of numbers (the "rows of one list" border) */}
      <dl className={`grid ${cols}`}>
        {cells.map((c) => (
          <div key={c.label} className="flex flex-col-reverse justify-end px-2 first:pl-0 [&+&]:border-l [&+&]:border-line">
            <dt className="text-sm leading-[1.6] text-muted">{c.label}</dt>
            <dd className="m-0 text-lg leading-normal font-bold">{c.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm leading-[1.6] text-muted">สตรีคนานที่สุด {longestStreak} วัน</p>
      <div className="flex flex-col">{links}</div>
    </section>
  );
}
