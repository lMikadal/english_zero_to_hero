// The ทางเดิน line on the home page (design/ui-v3 home-*): five stops of the course drawn from the learner's own days.
// Finished days are solid dots, today (when not finished yet) is a ring, days ahead are hollow. Decoration with a text
// equivalent on the page (the day number and "เรียนแล้ว N จาก 365 วัน"), so it is hidden from screen readers.
import { COURSE_DAYS } from "@/lib/progress/config";

export type WalkStop = { day: number; state: "done" | "today" | "next" };

/** Up to two days before `focus` and the days after it, five stops in all, never past day 365. */
export function walkDays(focus: number, finishedThrough: number, last = COURSE_DAYS): WalkStop[] {
  const first = Math.max(1, focus - 2);
  const stops: WalkStop[] = [];
  for (let day = first; day < first + 5 && day <= last; day++) {
    stops.push({ day, state: day <= finishedThrough ? "done" : day === focus ? "today" : "next" });
  }
  return stops;
}

// the stops climb to the right like a path up a hill (a 120 x 56 box)
const POINTS: readonly (readonly [number, number])[] = [[10, 46], [36, 36], [60, 24], [86, 30], [110, 12]];

function curve(points: readonly (readonly [number, number])[]): string {
  return points
    .map(([x, y], i) => {
      if (i === 0) return `M${x} ${y}`;
      const [px, py] = points[i - 1];
      const mid = (x - px) / 2;
      return `C${px + mid} ${py} ${x - mid} ${y} ${x} ${y}`;
    })
    .join(" ");
}

export function DayPath({ focus, finishedThrough }: { focus: number; finishedThrough: number }) {
  const stops = walkDays(focus, finishedThrough);
  const points = POINTS.slice(0, stops.length);
  // It gives way before the day heading does: no width attribute and min-w-0, so it shrinks below 120px and
  // "วันที่ 365 / 365" stays on one line at 360px wide (the heading does not shrink or wrap; TodayBlock).
  return (
    <svg aria-hidden="true" viewBox="0 0 120 56" fill="none" className="h-auto w-full max-w-[120px] min-w-0 flex-1">
      <path d={curve(points)} className="stroke-line" strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
      {stops.map((s, i) => {
        const [cx, cy] = points[i];
        return (
          <g key={s.day} data-day={s.day} data-state={s.state}>
            {s.state === "done" && <circle cx={cx} cy={cy} r="5" className="fill-accent stroke-accent" />}
            {s.state === "today" && (
              <>
                <circle cx={cx} cy={cy} r="8" className="fill-card stroke-accent" strokeWidth="2" />
                <circle cx={cx} cy={cy} r="3" className="fill-accent" />
              </>
            )}
            {s.state === "next" && <circle cx={cx} cy={cy} r="4" className="fill-card stroke-muted" strokeWidth="1.5" />}
          </g>
        );
      })}
    </svg>
  );
}
