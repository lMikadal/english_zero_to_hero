// /words: how many Oxford 3000 words the learner has met (has a review card), of those in the app (course + bonus decks).
import type { Oxford3000Summary } from "@/lib/words/bank";

const count = (n: number) => n.toLocaleString("en-US");

export function WordSummaryCard({ summary }: { summary: Oxford3000Summary }) {
  const percent = summary.total === 0 ? 0 : Math.floor((summary.met * 100) / summary.total);
  return (
    <section aria-labelledby="words-summary" className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="words-summary" className="text-base font-semibold">Oxford 3000</h2>
        <p className="shrink-0 text-sm text-muted">{`เรียนแล้ว ${count(summary.met)} / ${count(summary.total)} คำ`}</p>
      </div>
      <div
        role="progressbar"
        aria-label={`เรียนแล้ว ${count(summary.met)} จาก ${count(summary.total)} คำของ Oxford 3000`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1.5 w-full overflow-hidden rounded-full bg-surface"
      >
        {summary.met > 0 ? <div className="h-full min-w-1.5 rounded-full bg-accent" style={{ width: `${percent}%` }} /> : null}
      </div>
      {summary.byLevel.length > 0 ? (
        <ul className="grid grid-cols-4 gap-2">
          {summary.byLevel.map((l) => (
            <li key={l.level} className="flex flex-col items-center rounded-xl bg-surface px-1 py-1.5">
              <span className="text-sm font-semibold">{l.level}</span>
              <span className="text-sm text-muted">{`${count(l.met)} / ${count(l.total)}`}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-sm text-muted">นับคำ Oxford 3000 ที่มีในแอป (บทเรียน + ชุดคำเสริม) เรียนแล้ว = มีการ์ดทวนแล้ว</p>
    </section>
  );
}
