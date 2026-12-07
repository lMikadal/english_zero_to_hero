// Display helpers of the weakness drills (docs/PROGRESS.md 3.1): links, Thai texts and the retest verdict. Pure, client-safe.
import type { DrillStep, WeakPointNote } from "@/lib/drills/overview";
import { RETEST_PASSES_TO_FIX } from "@/lib/progress/config";
import { sessionResults, type DrillStatus } from "@/lib/progress/drills";
import { parseWeaknessTag, type Angle } from "@/lib/progress/weakness";

export const WEAK_POINTS_PATH = "/weak-points";

/** The drill or retest page of a weakness: `/weak-points/drill?w=<weakness tag>`. */
export const drillHref = (tag: string, step: DrillStep): string => `${WEAK_POINTS_PATH}/${step}?w=${encodeURIComponent(tag)}`;

export const STATUS_LABEL_TH: Record<DrillStatus, string> = {
  not_started: "ยังไม่เริ่ม",
  in_progress: "กำลังแก้",
  awaiting_retest: "รอทดสอบซ้ำ",
  fixed: "แก้ได้แล้ว",
};

export const NOTE_TH: Record<NonNullable<WeakPointNote>, string> = {
  sound: "ยังไม่มีบทฝึกเรื่องเสียง ตอนนี้ฝึกเสียงนี้ได้จากการเล่นบทที่เรียนแล้วซ้ำ",
  not_enough: "ข้อจากบทที่เรียนจบแล้วยังไม่พอสำหรับบทฝึกและบททดสอบชุดใหม่ของวันนี้ เรียนต่อหรือกลับมาพรุ่งนี้",
  tomorrow: "ผ่านบททดสอบวันนี้แล้ว ทดสอบซ้ำได้พรุ่งนี้",
  new_today: "เพิ่งพบจุดนี้วันนี้ บทฝึกจะพร้อมพรุ่งนี้ (ข้อในชุดมาจากบทที่เรียนจบก่อนวันนี้)",
};

/** The short explanation shown before a drill: what was wrong and what this drill does about it. */
export function explanationTh(angle: Angle): string {
  switch (angle) {
    case "phoneme":
      return "เสียงนี้ออกผิดหรือฟังแยกไม่ออกบ่อยในบทเรียน บทฝึกนี้มีฟังคู่คำที่ต่างกันแค่เสียงนี้ ฟังแล้วเลือกคำ และพูดตาม";
    case "vocab":
      return "คำนี้ตอบผิดบ่อยในบทเรียน บทฝึกนี้ใช้คำนี้กับคำอื่นที่คุณลืมบ่อย: จับคู่ความหมาย ฟังแล้วสะกด และแต่งประโยค";
    case "exerciseType":
      return "ข้อประเภทนี้ตอบผิดบ่อยในบทเรียน บทฝึกนี้ดึงข้อประเภทเดียวกันจากบทที่เรียนจบแล้ว ข้อที่เคยผิดมาก่อน แล้วตามด้วยข้อที่ไม่ได้ทำมานาน";
    case "skill":
      return "ทักษะนี้ได้คะแนนต่ำในบทเรียน 14 วันล่าสุด บทฝึกนี้ผสมข้อของทักษะนี้จากบทเรียนช่วงนั้น";
  }
}

export type RetestVerdict = "fixed" | "again_another_day" | "practice_again";
export type RetestOutcome = { graded: number; right: number; score: number; passed: boolean; verdict: RetestVerdict };

/**
 * The result of a retest the learner just finished, computed on the device with the SAME rule the status uses
 * (sessionResults): mean of the graded answers, pass at >= 80% with at least 5 graded answers. `priorPassOn` is the local
 * date of the last passed retest of the current cycle (null when none): a pass on another day makes the weakness fixed.
 */
export function retestOutcome(scores: readonly (number | null)[], tag: string, priorPassOn: string | null, today: string): RetestOutcome {
  const w = parseWeaknessTag(tag);
  const graded = scores.filter((s): s is number => s !== null);
  const right = graded.reduce((a, b) => a + b, 0);
  const at = new Date();
  const [result] = w
    ? sessionResults(
        scores.map((score) => ({ day: 1, skill: "", exerciseType: "", correct: score === 1, score, attemptNo: 1, tags: [tag], source: "retest", sessionId: "now", createdAt: at })),
        w,
        "UTC",
      )
    : [];
  const passed = result?.passed ?? false;
  const passesSoFar = priorPassOn !== null && priorPassOn !== today ? 1 : 0;
  const verdict: RetestVerdict = !passed ? "practice_again" : passesSoFar + 1 >= RETEST_PASSES_TO_FIX ? "fixed" : "again_another_day";
  return { graded: graded.length, right, score: graded.length === 0 ? 0 : right / graded.length, passed, verdict };
}
