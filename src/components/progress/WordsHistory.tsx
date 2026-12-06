import type { CumulativeWords } from "@/lib/progress/history";
import { count, DataTable, HistoryCard, thaiDate, WeekRange } from "./HistoryCard";

const W = 300;
const H = 150;
const AXIS_W = 44;
const RIGHT = 10;
const TOP = 10;
const BOTTOM = H - 6;

/** The smallest 1, 2 or 5 x 10^k at or above `n` (n > 0): the top of the y axis. */
function niceCeil(n: number): number {
  const p = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 5, 10]) if (m * p >= n) return m * p;
  return 10 * p;
}

/** A line with a point per week: words with a card by the end of the week. The latest total is written on the chart. */
export function WordsHistory({ words }: { words: CumulativeWords }) {
  const weeks = words.weeks;
  const last = weeks.at(-1);
  const growth = (last?.total ?? 0) - words.before;
  // 10% headroom so the last point is never at the very top, where its label would sit on the line
  const top = niceCeil(Math.max(1, ...weeks.map((w) => w.total)) * 1.1);
  const x = (i: number) => AXIS_W + (weeks.length > 1 ? (i / (weeks.length - 1)) * (W - AXIS_W - RIGHT) : 0);
  const y = (n: number) => BOTTOM - (n / top) * (BOTTOM - TOP);
  const label =
    "คำที่เรียนสะสมเมื่อสิ้นแต่ละสัปดาห์: " + weeks.map((w) => `สัปดาห์ที่เริ่ม ${thaiDate(w.weekStart)} ${count(w.total)} คำ`).join("; ");
  return (
    <HistoryCard
      title="คำที่เรียนสะสม"
      description="จำนวนคำที่เรียนแล้ว (มีการ์ดทวนคำศัพท์) รวมถึงสิ้นแต่ละสัปดาห์ 12 สัปดาห์ล่าสุด นับคำละครั้งตามวันที่ได้การ์ดใบแรก"
      empty={words.total === 0 || !last ? "ยังไม่มีข้อมูลพอ: ยังไม่มีคำที่เรียน คำเริ่มนับเมื่อเรียนจบบทแรก" : null}
    >
      <div>
        <p className="text-[15px] font-semibold">ตอนนี้ {count(words.total)} คำ</p>
        <p className="text-sm text-muted">เพิ่มขึ้น {count(growth)} คำใน {weeks.length} สัปดาห์</p>
      </div>
      <div className="flex flex-col gap-1">
        <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} width="100%" className="h-auto overflow-visible">
          {[0, top].map((g) => (
            <g key={g}>
              <line x1={AXIS_W} x2={W - RIGHT} y1={y(g)} y2={y(g)} strokeWidth={1} className="stroke-line" />
              <text x={AXIS_W - 6} y={y(g)} textAnchor="end" dominantBaseline="central" fontSize={12} className="fill-muted">{count(g)}</text>
            </g>
          ))}
          <polyline
            points={weeks.map((w, i) => `${x(i)},${y(w.total)}`).join(" ")}
            fill="none"
            strokeWidth={2}
            strokeLinejoin="round"
            className="stroke-accent"
          />
          {weeks.map((w, i) => (
            <circle key={w.weekStart} data-point cx={x(i)} cy={y(w.total)} r={4} strokeWidth={2} className="fill-accent stroke-card" />
          ))}
          {last ? (
            <text x={x(weeks.length - 1)} y={y(last.total) + (y(last.total) < TOP + 20 ? 18 : -10)} textAnchor="end" fontSize={12} fontWeight={600} className="fill-fg">
              {count(last.total)} คำ
            </text>
          ) : null}
        </svg>
        <div style={{ paddingLeft: `${(AXIS_W / W) * 100}%` }}>
          <WeekRange first={weeks[0]?.weekStart ?? ""} />
        </div>
      </div>
      <DataTable
        caption="คำที่เรียนสะสมเมื่อสิ้นแต่ละสัปดาห์"
        head={["สัปดาห์ที่เริ่ม", "คำสะสม"]}
        rows={weeks.map((w) => [thaiDate(w.weekStart), count(w.total)])}
      />
    </HistoryCard>
  );
}
