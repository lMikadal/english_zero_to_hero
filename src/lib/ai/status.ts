// The quiet status line on /settings: Thai only (the page renders the word "AI" itself, inside lang="en").
// Booleans and reasons in, never the key or a model id.
import type { AiConfig, AiFeatureState } from "./config";

function state(s: AiFeatureState): string {
  if (s.on) return "เปิดอยู่";
  if (s.reason === "no_model") return "ปิดอยู่ (ยังไม่ได้เลือกโมเดล)";
  if (s.reason === "unknown_model" || s.reason === "invalid_setting") return "ปิดอยู่ (ค่าที่ตั้งไม่ถูกต้อง)";
  return "ปิดอยู่";
}

export function aiStatusThai(c: Pick<AiConfig, "hasKey" | "writing" | "conversation">): string {
  if (!c.hasKey) return "ยังไม่ได้ตั้งค่า";
  return `ตรวจงานเขียน${state(c.writing)} ฝึกสนทนา${state(c.conversation)}`;
}
