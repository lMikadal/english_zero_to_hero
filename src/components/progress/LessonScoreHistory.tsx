import type { WeeklyScore } from "@/lib/progress/history";
import { count, DataTable, HistoryCard, percent, thaiDate, WeekRange } from "./HistoryCard";

const W = 300;
const H = 150;
const AXIS_W = 36;
const TOP = 18; // room for the label above the latest bar
const BOTTOM = H - 2;

/** One column per week (0-100%); a week without a scored lesson has no column at all, so a gap never reads as 0%. */
export function LessonScoreHistory({ weeks }: { weeks: readonly WeeklyScore[] }) {
  const scored = weeks.filter((w): w is WeeklyScore & { average: number } => w.average !== null);
  const latest = scored.at(-1);
  const slot = (W - AXIS_W) / Math.max(weeks.length, 1);
  const bar = Math.min(16, slot - 6);
  const y = (fraction: number) => BOTTOM - fraction * (BOTTOM - TOP);
  const label =
    "คะแนนบทเรียนเฉลี่ยรายสัปดาห์: " +
    [
      ...scored.map((w) => `สัปดาห์ที่เริ่ม ${thaiDate(w.weekStart)} ${percent(w.average)} (${count(w.lessons)} บท)`),
      ...(scored.length < weeks.length ? ["สัปดาห์อื่นไม่มีบทเรียนที่จบ"] : []),
    ].join("; ");
  return (
    <HistoryCard
      title="คะแนนบทเรียนรายสัปดาห์"
      description="คะแนนเฉลี่ยของบทเรียนที่เรียนจบในแต่ละสัปดาห์ (คะแนนเดียวกับตอนจบบท) 12 สัปดาห์ล่าสุด สัปดาห์ที่ไม่ได้จบบทเว้นว่างไว้"
      empty={latest ? null : "ยังไม่มีข้อมูลพอ: ยังไม่มีบทเรียนที่จบพร้อมคะแนนใน 12 สัปดาห์ล่าสุด"}
    >
      {latest ? (
        <>
          <div>
            <p className="text-[15px] font-semibold">
              เฉลี่ย {percent(latest.average)} ในสัปดาห์ที่เริ่ม {thaiDate(latest.weekStart)} ({count(latest.lessons)} บท)
            </p>
            <p className="text-sm text-muted">มีบทเรียนที่จบ {scored.length} จาก {weeks.length} สัปดาห์</p>
          </div>
          <div className="flex flex-col gap-1">
            <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} width="100%" className="h-auto overflow-visible">
              {[0, 0.5, 1].map((g) => (
                <g key={g}>
                  <line x1={AXIS_W} x2={W} y1={y(g)} y2={y(g)} strokeWidth={1} className="stroke-line" />
                  <text x={AXIS_W - 6} y={y(g)} textAnchor="end" dominantBaseline="central" fontSize={12} className="fill-muted">{percent(g)}</text>
                </g>
              ))}
              {weeks.map((w, i) => {
                if (w.average === null) return null;
                const x = AXIS_W + i * slot + (slot - bar) / 2;
                const top = Math.min(y(w.average), BOTTOM - 2); // a real 0% still shows as a thin bar
                return (
                  <g key={w.weekStart}>
                    <rect data-bar x={x} y={top} width={bar} height={BOTTOM - top} rx={3} className="fill-accent" />
                    {w === latest ? (
                      <text x={x + bar / 2} y={top - 5} textAnchor="middle" fontSize={12} fontWeight={600} className="fill-fg">{percent(w.average)}</text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
            <div style={{ paddingLeft: `${(AXIS_W / W) * 100}%` }}>
              <WeekRange first={weeks[0].weekStart} />
            </div>
          </div>
          <DataTable
            caption="คะแนนบทเรียนเฉลี่ยแต่ละสัปดาห์"
            head={["สัปดาห์ที่เริ่ม", "คะแนนเฉลี่ย", "บทเรียนที่จบ"]}
            rows={weeks.map((w) => [thaiDate(w.weekStart), w.average === null ? "ไม่มีบทเรียนที่จบ" : percent(w.average), count(w.lessons)])}
          />
        </>
      ) : null}
    </HistoryCard>
  );
}
