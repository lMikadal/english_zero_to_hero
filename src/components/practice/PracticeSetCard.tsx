// /practice: "เลือกฝึกเอง", one link per skill to today's first practice set of that skill (docs/plans/replay-plan.md 9).
// Plain links, no client state: a tap starts the set, and every row is a 48px target at 360px.
import Link from "next/link";
import { REPLAY_SKILLS } from "@/lib/attempts/contract";
import { REPLAY_SKILL_LABEL_TH } from "@/lib/practice/replay";
import { PRACTICE_SET_MIN, PRACTICE_SET_SIZE, practiceSetHref, type PracticeSetOverview } from "@/lib/practice/set";

const ROW = "flex min-h-12 items-center justify-between gap-3 rounded-xl border border-line px-4 py-2 text-[15px]";

export function PracticeSetCard({ overview }: { overview: PracticeSetOverview }) {
  return (
    <section aria-labelledby="practice-set-title" className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-4">
      <div className="min-w-0">
        <h2 id="practice-set-title" className="text-lg font-semibold">เลือกฝึกเอง</h2>
        <p className="break-words text-sm text-muted">เลือกทักษะ ฝึกชุดละไม่เกิน {PRACTICE_SET_SIZE} ข้อ คละจากบทที่เรียนจบแล้ว</p>
      </div>
      <div className="flex flex-col gap-2">
        {REPLAY_SKILLS.map((skill) => {
          const count = overview.counts[skill];
          const label = `ฝึก${REPLAY_SKILL_LABEL_TH[skill]}`;
          return count >= PRACTICE_SET_MIN ? (
            <Link key={skill} href={practiceSetHref(skill, 1)} className={`${ROW} font-medium text-fg`}>
              <span>{label}</span>{" "}
              <span className="flex items-center gap-1 text-sm text-muted">
                {Math.min(count, PRACTICE_SET_SIZE)} ข้อ
                <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m7.5 5 5 5-5 5" />
                </svg>
              </span>
            </Link>
          ) : (
            <p key={skill} className={`${ROW} bg-surface text-muted`}>
              <span>{label}</span>{" "}
              <span className="text-sm">ข้อยังไม่พอ</span>
            </p>
          );
        })}
      </div>
      {overview.laterToday && <p className="text-sm text-muted">บทที่เรียนจบวันนี้จะเข้าชุดฝึกได้ตั้งแต่พรุ่งนี้</p>}
      <p className="text-sm text-muted">ชุดเดิมทั้งวัน · ทำจบชุดและตอบอย่างน้อยหนึ่งข้อ นับสตรีค</p>
    </section>
  );
}
