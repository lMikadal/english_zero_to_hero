// The weak-points list (/weak-points) and its card on /practice (docs/PROGRESS.md 3.1). No state: rendered on the server.
import Link from "next/link";
import { percentShown } from "@/components/checkpoint/view";
import { buttonClass } from "@/components/ui/button-styles";
import type { DrillStep, FixedEntry, WeakPointEntry } from "@/lib/drills/overview";
import type { WeakPointLabel } from "@/lib/progress/labels";
import { drillHref, NOTE_TH, STATUS_LABEL_TH, WEAK_POINTS_PATH } from "./view";

export type LabelledEntry = WeakPointEntry & { label: WeakPointLabel };
export type LabelledFixed = FixedEntry & { label: WeakPointLabel };

const STEP_TH: Record<DrillStep, string> = { drill: "ฝึก", retest: "ทดสอบ" };

function Label({ label }: { label: WeakPointLabel }) {
  return (
    <span className="min-w-0 break-words text-[15px] font-semibold">
      {label.th}
      {label.en ? <>{" "}<span lang="en">{label.en}</span></> : null}
    </span>
  );
}

function Retests({ retests }: { retests: WeakPointEntry["retests"] }) {
  if (retests.length === 0) return null;
  return (
    <p className="text-sm text-muted">
      บททดสอบ: {retests.map((r) => `${percentShown(r.score)}%${r.passed ? " ผ่าน" : ""}`).join(" · ")}
    </p>
  );
}

function Pill({ children, tone }: { children: string; tone: "good" | "hint" | "plain" }) {
  const cls = tone === "good" ? "bg-good-soft text-good-fg" : tone === "hint" ? "bg-hint-soft text-hint-fg" : "bg-surface text-muted";
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${cls}`}>{children}</span>;
}

function Point({ p }: { p: LabelledEntry }) {
  // the secondary drill button after a retest is "ฝึกอีกรอบ" (a new set); on its own it is "ฝึก"
  const secondaryText = p.secondary === "drill" && p.status !== "not_started" ? "ฝึกอีกรอบ" : p.secondary ? STEP_TH[p.secondary] : "";
  return (
    <li className="flex flex-col gap-2.5 py-3.5 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3">
        <Label label={p.label} />
        <span className="shrink-0 text-sm text-muted">ผิด {percentShown(p.errorRate)}%</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Pill tone={p.status === "awaiting_retest" ? "good" : "plain"}>{STATUS_LABEL_TH[p.status]}</Pill>
        {p.recommended ? <Pill tone="hint">แนะนำวันนี้</Pill> : null}
      </div>
      <Retests retests={p.retests} />
      {p.note ? <p className="text-sm text-muted">{NOTE_TH[p.note]}</p> : null}
      {p.primary || p.secondary ? (
        <div className="flex flex-col gap-2">
          {p.primary ? (
            <Link href={drillHref(p.tag, p.primary)} className={buttonClass("primary")}>
              {STEP_TH[p.primary]}{" "}<span className="sr-only">{p.label.th} {p.label.en ?? ""}</span>
            </Link>
          ) : null}
          {p.secondary ? (
            <Link href={drillHref(p.tag, p.secondary)} className={buttonClass("secondary")}>
              {secondaryText}{" "}<span className="sr-only">{p.label.th} {p.label.en ?? ""}</span>
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function WeakPointList({ points, fixed }: { points: LabelledEntry[]; fixed: LabelledFixed[] }) {
  return (
    <>
      <section aria-labelledby="weak-now" className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
        <h2 id="weak-now" className="text-base font-semibold">จุดอ่อนตอนนี้</h2>
        {points.length === 0 ? (
          <p className="text-[15px] text-muted">ยังไม่พบจุดอ่อน (นับเมื่อตอบเรื่องเดียวกันอย่างน้อย 5 ข้อใน 14 วันล่าสุด และผิด 30% ขึ้นไป)</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {points.map((p) => <Point key={p.tag} p={p} />)}
          </ul>
        )}
      </section>
      {fixed.length > 0 ? (
        <section aria-labelledby="weak-fixed" className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
          <h2 id="weak-fixed" className="text-base font-semibold">แก้ได้แล้ว</h2>
          <ul className="flex flex-col divide-y divide-line">
            {fixed.map((f) => (
              <li key={f.tag} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-3">
                  <Label label={f.label} />
                  <Pill tone="good">แก้ได้แล้ว</Pill>
                </div>
                <Retests retests={f.retests} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** The card on /practice: today's recommended points (at most 2) and the way to the whole list. */
export function WeakPointsPracticeCard({ points }: { points: LabelledEntry[] }) {
  const today = points.filter((p) => p.recommended);
  return (
    <section aria-labelledby="practice-weak" className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
      <h2 id="practice-weak" className="text-base font-semibold">บทพัฒนาจุดอ่อน</h2>
      {points.length === 0 ? (
        <p className="text-[15px] text-muted">ยังไม่พบจุดอ่อน เมื่อพบ บทฝึกและบททดสอบจะอยู่ที่นี่</p>
      ) : (
        <>
          {today.length > 0 ? (
            <ul className="flex flex-col gap-1.5">
              <li className="text-sm text-muted">แนะนำวันนี้</li>
              {today.map((p) => (
                <li key={p.tag} className="flex items-baseline justify-between gap-3">
                  <Label label={p.label} />
                  <span className="shrink-0 text-sm text-muted">{STATUS_LABEL_TH[p.status]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[15px] text-muted">วันนี้ไม่มีจุดอ่อนที่แนะนำให้ฝึก</p>
          )}
          <Link href={WEAK_POINTS_PATH} className={buttonClass("secondary")}>ดูจุดอ่อนทั้งหมด ({points.length} จุด)</Link>
        </>
      )}
    </section>
  );
}
