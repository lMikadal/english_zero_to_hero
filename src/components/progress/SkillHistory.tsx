import { percentShown } from "@/components/checkpoint/view";
import { SKILL_LABEL_TH } from "@/lib/progress/labels";
import type { SkillComparison, SkillWindow } from "@/lib/progress/history";
import { DataTable, HistoryCard, percent } from "./HistoryCard";

const NOT_ENOUGH = "ข้อมูลไม่พอ";
const shown = (w: SkillWindow) => (w.share === null ? NOT_ENOUGH : percent(w.share));
const WINDOWS = [
  { key: "current", label: "14 วันล่าสุด", bar: "fill-accent" },
  { key: "previous", label: "14 วันก่อนหน้า", bar: "fill-muted" },
] as const;

/** A 0-100% track with the share drawn on it; no fill at all when the window has too few answers or the share is a real 0%. */
function Bar({ share, className }: { share: number | null; className: string }) {
  return (
    <svg viewBox="0 0 100 10" preserveAspectRatio="none" width="100%" height={10} aria-hidden="true" className="block">
      <rect width={100} height={10} rx={2} className="fill-surface" />
      {share === null || share <= 0 ? null : <rect data-bar width={Math.max(share * 100, 1)} height={10} rx={2} className={className} />}
    </svg>
  );
}

/** Per skill: two labelled bars (the last 14 days, the 14 days before) with the percentages written next to them. */
export function SkillHistory({ skills }: { skills: readonly SkillComparison[] }) {
  const anyData = skills.some((s) => s.current.share !== null || s.previous.share !== null);
  let better = 0;
  let worse = 0;
  let same = 0;
  for (const s of skills) {
    if (s.current.share === null || s.previous.share === null) continue;
    const delta = percentShown(s.current.share) - percentShown(s.previous.share); // the two numbers the learner reads
    if (delta > 0) better += 1;
    else if (delta < 0) worse += 1;
    else same += 1;
  }
  const compared = better + worse + same;
  const label =
    "สัดส่วนที่ตอบถูก 14 วันล่าสุดเทียบกับ 14 วันก่อนหน้า: " +
    skills.map((s) => `${SKILL_LABEL_TH[s.skill]} ล่าสุด ${shown(s.current)} ก่อนหน้า ${shown(s.previous)}`).join("; ");
  return (
    <HistoryCard
      title="ทักษะ: 14 วันล่าสุดเทียบกับ 14 วันก่อนหน้า"
      description="สัดส่วนที่ตอบถูกในบทเรียนและแบบทดสอบประจำเดือน (นับเฉพาะการตอบครั้งแรกของข้อที่มีคะแนน) ช่วงที่มีไม่ถึง 5 ข้อแสดงว่า “ข้อมูลไม่พอ”"
      empty={anyData ? null : "ยังไม่มีข้อมูลพอ: ต้องตอบข้อที่มีคะแนนของทักษะเดียวกันอย่างน้อย 5 ข้อใน 14 วัน"}
    >
      <p className="text-[15px] font-semibold">
        {compared > 0 ? `ดีขึ้น ${better} ทักษะ · ลดลง ${worse} ทักษะ · เท่าเดิม ${same} ทักษะ` : "ยังเทียบไม่ได้: ต้องมีข้อมูลพอทั้งสองช่วงในทักษะเดียวกัน"}
      </p>
      <div role="img" aria-label={label}>
        <ul className="flex flex-col gap-3">
          {skills.map((s) => (
            <li key={s.skill} className="flex flex-col gap-1">
              <span className="text-[15px] font-semibold">{SKILL_LABEL_TH[s.skill]}</span>
              {WINDOWS.map((w) => (
                <div key={w.key} className="grid grid-cols-[6.5rem_1fr_5.5rem] items-center gap-2 text-sm">
                  <span className="text-muted">{w.label}</span>
                  <Bar share={s[w.key].share} className={w.bar} />
                  <span className={`text-right ${s[w.key].share === null ? "text-muted" : "font-semibold"}`}>{shown(s[w.key])}</span>
                </div>
              ))}
            </li>
          ))}
        </ul>
      </div>
      <DataTable
        caption="สัดส่วนที่ตอบถูกแต่ละทักษะ (จำนวนข้อที่มีคะแนน)"
        head={["ทักษะ", "14 วันล่าสุด", "14 วันก่อนหน้า"]}
        rows={skills.map((s) => [SKILL_LABEL_TH[s.skill], `${shown(s.current)} (${s.current.graded} ข้อ)`, `${shown(s.previous)} (${s.previous.graded} ข้อ)`])}
      />
    </HistoryCard>
  );
}
