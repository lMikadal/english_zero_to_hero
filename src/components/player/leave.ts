/**
 * What the "leave?" sheet says (PlayerFrame `leave`), per player. Each text says what really happens when the learner
 * comes back, so it differs per player:
 * - a lesson, a replay and a practice set keep their place only in the open page (LessonPlayer state): opened again they
 *   start a new session from the first item. The answers already sent stay stored.
 * - a checkpoint sitting is resumed from the answers the server has, within 24 hours of its first answer (findOpenSitting).
 * - a drill or retest left midway is resumed the same day (drill-session.ts `resume`).
 */
export type LeaveAsk = { title: string; text: string; stay: string; leave: string };

export const LEAVE_LESSON: LeaveAsk = {
  title: "ออกจากบทเรียนนี้?",
  text: "ถ้าออกตอนนี้ ครั้งหน้าจะเริ่มบทนี้ใหม่ตั้งแต่ข้อแรก",
  stay: "เรียนต่อ",
  leave: "ออกจากบทเรียน",
};

export const LEAVE_SET: LeaveAsk = {
  title: "ออกจากชุดฝึกนี้?",
  text: "ถ้าออกตอนนี้ ครั้งหน้าจะเริ่มชุดนี้ใหม่ตั้งแต่ข้อแรก",
  stay: "ฝึกต่อ",
  leave: "ออกจากชุดฝึก",
};

export const LEAVE_CHECKPOINT: LeaveAsk = {
  title: "ออกจากแบบทดสอบนี้?",
  text: "คำตอบที่ตอบไปแล้วเก็บไว้ กลับมาทำต่อจากข้อที่ค้างไว้ได้ภายใน 24 ชั่วโมงหลังตอบข้อแรก",
  stay: "ทำต่อ",
  leave: "ออกจากแบบทดสอบ",
};

const DRILL_TEXT = "คำตอบที่ตอบไปแล้วเก็บไว้ กลับมาทำต่อจากข้อที่ค้างไว้ได้ภายในวันนี้";

export const LEAVE_DRILL: LeaveAsk = { title: "ออกจากบทฝึกนี้?", text: DRILL_TEXT, stay: "ฝึกต่อ", leave: "ออกจากบทฝึก" };

export const LEAVE_RETEST: LeaveAsk = { title: "ออกจากบททดสอบนี้?", text: DRILL_TEXT, stay: "ทำต่อ", leave: "ออกจากบททดสอบ" };
