import type { LessonSummary as Summary } from "@/lib/attempts/contract";
import type { LessonPlan } from "@/lib/progress/lesson-plan";

/** `id` is the vocab id: two entries can be spelled the same (a noun and a verb), so rows are keyed by it. */
export type SummaryWord = { id: string; word: string; th: string };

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

/**
 * The short summary after a finished lesson (first completion only, never a replay): the words learned so far and whether the
 * learner is on plan (both from the server's answer, so absent while the completion is queued offline), and the new words of
 * this lesson (from the lesson file, so always there). The word list is closed until asked for, one word per line, so the
 * buttons under the block stay on screen at 360px. Renders nothing when there is nothing to say.
 */
export function LessonSummary({ words, summary }: { words: readonly SummaryWord[]; summary: Summary | null }) {
  if (words.length === 0 && !summary) return null;
  const shown = words.slice(0, MAX_WORDS);
  return (
    // a ui-v3 block (design/ui-v3/README.md): card colour, 20px radius, no frame; rows split by a line
    <div className="flex flex-col divide-y divide-line rounded-[20px] bg-card px-5 py-1">
      <h2 className="py-3 text-sm leading-[1.6] font-medium text-muted">สรุปวันนี้</h2>
      {summary ? (
        <p className="flex items-baseline justify-between gap-3 py-3 text-base leading-normal">
          <span className="text-muted">คำที่เรียนแล้ว</span>
          <span className="font-bold whitespace-nowrap text-fg">{summary.wordsLearned} คำ</span>
        </p>
      ) : null}
      {summary?.plan ? (
        <p className="flex items-baseline justify-between gap-3 py-3 text-base leading-normal">
          <span className="shrink-0 text-muted">แผน 365 วัน</span>
          <span className="text-pretty text-right font-bold text-fg">{planText(summary.plan)}</span>
        </p>
      ) : null}
      {words.length > 0 ? (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2 text-base leading-normal font-bold text-fg [&::-webkit-details-marker]:hidden">
            <span>คำใหม่วันนี้ ({words.length})</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0 text-muted group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9.5 6 6 6-6" />
            </svg>
          </summary>
          <ul aria-label="คำใหม่วันนี้" className="flex flex-col divide-y divide-line">
            {shown.map((w) => (
              <li key={w.id} className="flex items-baseline justify-between gap-3 py-2">
                <span lang="en" className="truncate text-base leading-normal font-medium text-fg">{w.word}</span>
                <span className="truncate text-sm leading-relaxed text-muted">{w.th}</span>
              </li>
            ))}
          </ul>
          {words.length > shown.length ? <p className="pt-1 pb-3 text-sm leading-[1.6] text-muted">และอีก {words.length - shown.length} คำ</p> : null}
        </details>
      ) : null}
    </div>
  );
}
