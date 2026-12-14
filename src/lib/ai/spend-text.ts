// The Thai lines of the AI spend block on /settings (docs/plans/ai-plan.md 3.13). Pure; type-only import of the summary.
// Dollars only, never micro units: two decimals from one cent, "น้อยกว่า $0.01" above zero and under a cent. Spend is
// rounded up (never shown lower than recorded, like pricing.ts), what is left of the cap rounded down.
import type { AiSpendSummary } from "./spend-summary";

const CENT = 10_000; // micro-USD

export function formatUsd(micro: number, round: "up" | "down" = "up"): string {
  if (micro <= 0) return "$0.00";
  if (micro < CENT) return "น้อยกว่า $0.01";
  const cents = round === "up" ? Math.ceil(micro / CENT) : Math.floor(micro / CENT);
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export type AiSpendText = {
  total: string;
  features: string[];
  cap: string;
  /** muted: a neutral hint; hint: the cap is reached (the warning colour, never the red of a wrong answer) */
  capNote: { text: string; tone: "muted" | "hint" } | null;
  lastMonth: string;
  note: string;
};

const failed = (n: number) => (n > 0 ? ` (ไม่สำเร็จ ${n})` : "");

export function aiSpendText(s: AiSpendSummary): AiSpendText {
  const m = s.thisMonth;
  const features = [`ตรวจงานเขียน ${m.writing.calls} ครั้ง${failed(m.writing.failedCalls)}`, `คุยกับ AI ${m.conversation.calls} รอบ${failed(m.conversation.failedCalls)}`];
  if (m.eval.calls > 0) features.push(`ทดสอบเทียบโมเดล ${m.eval.calls} ครั้ง${failed(m.eval.failedCalls)}`);

  let cap: string;
  let capNote: AiSpendText["capNote"];
  if (s.capMicroUsd === null) {
    cap = "ไม่ได้ตั้งวงเงินของแอป";
    capNote = { text: "วงเงินของบัญชีใน Claude Console ยังใช้ตามปกติ", tone: "muted" };
  } else if (s.capReached) {
    cap = `วงเงินของแอป ${formatUsd(s.capMicroUsd)}`;
    capNote = { text: "ถึงวงเงินเดือนนี้แล้ว", tone: "hint" };
  } else {
    cap = `วงเงินของแอป ${formatUsd(s.capMicroUsd)} เหลือ ${formatUsd(s.leftMicroUsd ?? 0, "down")}`;
    capNote = null;
  }

  return {
    total: `ใช้ไปเดือนนี้ ${formatUsd(m.totalMicroUsd)}`,
    features,
    cap,
    capNote,
    lastMonth: `เดือนที่แล้ว ${formatUsd(s.lastMonth.totalMicroUsd)}`,
    note: "เป็นยอดที่แอปประมาณเองจากจำนวน token ไม่ใช่ใบแจ้งหนี้ การเรียกที่ยังไม่จบหรือไม่รู้ผลนับที่ราคาสูงสุด จึงอาจสูงกว่าจริง",
  };
}
