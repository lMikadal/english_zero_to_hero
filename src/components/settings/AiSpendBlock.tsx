// This month's AI spend under the AI status line of /settings (docs/plans/ai-plan.md 3.13, docs/plans/login-plan.md G).
// Server-rendered from the page's own read of ai_calls: no fetch, no button, no chart. What it holds is decided by the
// summary (the owner: the household, a line per learner; anyone else: their own figures only). Quiet muted text; the only colour is the hint (warning)
// token when the app cap is reached, never the red of a wrong answer.
import { MixedText } from "@/components/exercises/ui/MixedText";
import type { AiSpendSummary } from "@/lib/ai/spend-summary";
import { aiSpendText } from "@/lib/ai/spend-text";

export function AiSpendBlock({ summary }: { summary: AiSpendSummary | "unavailable" }) {
  if (summary === "unavailable") {
    return (
      <section aria-label="ค่าใช้จ่าย AI" className="text-sm text-muted">
        <p>
          <MixedText text="อ่านยอดใช้ AI ไม่ได้ในตอนนี้ ลองเปิดหน้านี้ใหม่" />
        </p>
      </section>
    );
  }
  const t = aiSpendText(summary);
  return (
    <section aria-label="ค่าใช้จ่าย AI" className="flex flex-col gap-1 text-sm text-muted">
      <p className="font-medium text-fg">{t.total}</p>
      {t.features.map((line) => (
        <p key={line}>
          <MixedText text={line} />
        </p>
      ))}
      {t.learners.length > 0 ? (
        <ul aria-label="ยอดของแต่ละคน" className="flex flex-col gap-1">
          {t.learners.map((line, i) => (
            <li key={i}>
              <MixedText text={line} />
            </li>
          ))}
        </ul>
      ) : null}
      <p>{t.cap}</p>
      {t.capNote ? (
        <p className={t.capNote.tone === "hint" ? "font-medium text-hint-fg" : undefined}>
          <MixedText text={t.capNote.text} />
        </p>
      ) : null}
      {t.unfinished ? <p>{t.unfinished}</p> : null}
      <p>{t.lastMonth}</p>
      <p>
        <MixedText text={t.note} />
      </p>
    </section>
  );
}
