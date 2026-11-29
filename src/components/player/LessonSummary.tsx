import { Card } from "@/components/exercises/ui/Card";
import type { LessonSummary as Summary } from "@/lib/attempts/contract";
import type { LessonPlan } from "@/lib/progress/lesson-plan";

export type SummaryWord = { word: string; th: string };

/** No lesson has more than 12 words today; a longer list is cut here so the block can never grow past a screen. */
const MAX_WORDS = 12;

/** "2028-03-12" -> "12 มี.ค. 2571": a calendar date (no time, so no zone can move it), Thai month, Buddhist year. */
export function thaiDate(date: string): string {
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** The plan line in the three states of docs/PROGRESS.md section 5. */
export function planText(plan: LessonPlan): string {
  if (plan.status === "on_track") return "ทันแผน";
  if (plan.status === "slightly_behind") return `ช้าเล็กน้อย ${plan.daysBehind} วัน`;
  return `ช้ากว่าแผน ${plan.daysBehind} วัน · ${plan.projectedFinish ? `คาดว่าจบ ${thaiDate(plan.projectedFinish)}` : "ยังคำนวณวันจบไม่ได้"}`;
}

const LIST = {
  // A: one word per line, closed until asked for, so the buttons under the block stay on screen
  collapsed: { open: false, list: "flex flex-col divide-y divide-line", item: "flex items-baseline justify-between gap-3 py-2" },
  // B: two columns, open from the start
  grid: { open: true, list: "grid grid-cols-2 gap-x-4 gap-y-2 pb-3 pt-1", item: "flex min-w-0 flex-col" },
} as const;

/**
 * The short summary after a finished lesson (first completion only, never a replay): the words learned so far and whether the
 * learner is on plan (both from the server's answer, so absent while the completion is queued offline), and the new words of
 * this lesson (from the lesson file, so always there). Renders nothing when there is nothing to say.
 */
export function LessonSummary({ words, summary, layout = "collapsed" }: { words: readonly SummaryWord[]; summary: Summary | null; layout?: keyof typeof LIST }) {
  if (words.length === 0 && !summary) return null;
  const look = LIST[layout];
  const shown = words.slice(0, MAX_WORDS);
  return (
    <Card pad="px-4 py-1" className="divide-y divide-line">
      <h2 className="py-3 text-[13px] font-medium text-muted">สรุปวันนี้</h2>
      {summary ? (
        <p className="flex items-baseline justify-between gap-3 py-3 text-[15px]">
          <span className="text-muted">คำที่เรียนแล้ว</span>
          <span className="font-bold text-fg">{summary.wordsLearned} คำ</span>
        </p>
      ) : null}
      {summary?.plan ? (
        <p className="flex items-baseline justify-between gap-3 py-3 text-[15px]">
          <span className="shrink-0 text-muted">แผน 365 วัน</span>
          <span className="text-pretty text-right font-bold text-fg">{planText(summary.plan)}</span>
        </p>
      ) : null}
      {words.length > 0 ? (
        <details open={look.open} className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2 text-[15px] font-bold text-fg [&::-webkit-details-marker]:hidden">
            <span>คำใหม่วันนี้ ({words.length})</span>
            <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-180">▾</span>
          </summary>
          <ul aria-label="คำใหม่วันนี้" className={look.list}>
            {shown.map((w) => (
              <li key={w.word} className={look.item}>
                <span lang="en" className="truncate text-[15px] font-medium text-fg">{w.word}</span>
                <span className="truncate text-sm leading-relaxed text-muted">{w.th}</span>
              </li>
            ))}
          </ul>
          {words.length > shown.length ? <p className="pb-3 pt-1 text-sm text-muted">และอีก {words.length - shown.length} คำ</p> : null}
        </details>
      ) : null}
    </Card>
  );
}
