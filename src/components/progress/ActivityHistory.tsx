import type { ActivityGrid } from "@/lib/progress/history";
import { DataTable, HistoryCard, thaiDate, WeekRange } from "./HistoryCard";

const WEEKDAYS = ["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."];
const LABEL_W = 30;
const PITCH = 32;
const CELL = 26;

/** One column per week (Monday on top), one square per day: filled = active, hollow = not active, none = not yet. */
export function ActivityHistory({ activity }: { activity: ActivityGrid }) {
  const first = activity.weeks[0]?.start ?? activity.today;
  const summary = `เรียน ${activity.activeDays} วันจาก ${activity.elapsedDays} วัน`;
  const width = LABEL_W + activity.weeks.length * PITCH;
  const height = 7 * PITCH;
  return (
    <HistoryCard
      title="วันที่เรียน 8 สัปดาห์ล่าสุด"
      description="วันที่ได้เรียน (นับแบบเดียวกับสตรีค) คอลัมน์ละ 1 สัปดาห์ เริ่มวันจันทร์ คอลัมน์ขวาสุดคือสัปดาห์นี้"
      empty={activity.activeDays === 0 ? "ยังไม่มีข้อมูลพอ: ยังไม่มีวันที่เรียนใน 8 สัปดาห์ล่าสุด" : null}
    >
      <p className="text-[15px] font-semibold">{summary}</p>
      <div className="flex max-w-80 flex-col gap-1">
        <svg
          role="img"
          aria-label={`วันที่เรียน ${thaiDate(first)} ถึง ${thaiDate(activity.today)}: ${summary}`}
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          className="h-auto"
        >
          {WEEKDAYS.map((d, i) => (
            <text key={d} x={0} y={i * PITCH + CELL / 2} dominantBaseline="central" fontSize={12} className="fill-muted">{d}</text>
          ))}
          {activity.weeks.map((w, col) =>
            w.days.map((d, row) =>
              d.future ? null : (
                <rect
                  key={d.date}
                  data-day={d.active ? "active" : "inactive"}
                  x={LABEL_W + col * PITCH + (d.active ? 0 : 1)}
                  y={row * PITCH + (d.active ? 0 : 1)}
                  width={d.active ? CELL : CELL - 2}
                  height={d.active ? CELL : CELL - 2}
                  rx={5}
                  strokeWidth={d.active ? 0 : 2}
                  className={d.active ? "fill-accent" : "fill-none stroke-control"}
                />
              ),
            ),
          )}
        </svg>
        <div style={{ paddingLeft: `${(LABEL_W / width) * 100}%` }}>
          <WeekRange first={first} />
        </div>
      </div>
      <div aria-hidden="true" className="flex gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 12 12" width={12} height={12}><rect width={12} height={12} rx={3} className="fill-accent" /></svg>
          เรียน
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 12 12" width={12} height={12}><rect x={1} y={1} width={10} height={10} rx={3} strokeWidth={2} className="fill-none stroke-control" /></svg>
          ไม่ได้เรียน
        </span>
      </div>
      <DataTable
        caption="วันที่เรียนแต่ละสัปดาห์"
        head={["สัปดาห์ที่เริ่ม", "วันที่เรียน", "จำนวนวัน"]}
        rows={activity.weeks.map((w) => {
          const days = w.days.filter((d) => d.active);
          return [thaiDate(w.start), days.length > 0 ? days.map((d) => thaiDate(d.date)).join(", ") : "ไม่ได้เรียน", String(days.length)];
        })}
      />
    </HistoryCard>
  );
}
