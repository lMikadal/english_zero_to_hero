// The Thai lines of the AI spend block on /settings (docs/plans/ai-plan.md 3.13, docs/plans/login-plan.md G). Pure;
// type-only import of the summary. The owner of a one-learner household reads exactly the lines of before login; with a
// second learner (or rows of a removed one) the owner gets the household total and one line per learner instead of the
// feature lines. Any other learner gets their own figures and a line that the cap is shared, never its amount.
// Dollars only, never micro units: two decimals from one cent, "น้อยกว่า $0.01" above zero and under a cent. Spend is
// rounded up (never shown lower than recorded, like pricing.ts); the cap and what is left of it are rounded down.
import type { AiSpendSummary, HouseholdSpendSummary, LearnerSpend, LearnerSpendSummary } from "./spend-summary";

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
  /** the owner's per-learner lines (household of two or more, or rows of a removed learner); otherwise empty */
  learners: string[];
  cap: string;
  /** muted: a neutral hint; hint: the cap is reached (the warning colour, never the red of a wrong answer) */
  capNote: { text: string; tone: "muted" | "hint" } | null;
  /** rows without a result yet (running, or never came back), counted at their maximum cost */
  unfinished: string | null;
  lastMonth: string;
  note: string;
};

// failed = finished and not ok, refusals included (ai_busy, ai_cap_reached): each is a row and a call the learner made
const failed = (n: number) => (n > 0 ? ` (ไม่สำเร็จ ${n})` : "");

const NOTE = "เป็นยอดที่แอปประมาณเองจากจำนวน token ไม่ใช่ใบแจ้งหนี้ การเรียกที่ยังไม่จบหรือไม่รู้ผลนับที่ราคาสูงสุด จึงอาจสูงกว่าจริง";
const REMOVED_LEARNERS = "ผู้เรียนที่ลบแล้ว";
const SHARED_CAP = "วงเงินของแอปใช้ร่วมกันทั้งบ้าน";
const CAP_REACHED = { text: "ถึงวงเงินเดือนนี้แล้ว", tone: "hint" } as const;

function featureLines(m: AiSpendSummary["thisMonth"]): string[] {
  const lines = [`ตรวจงานเขียน ${m.writing.calls} ครั้ง${failed(m.writing.failedCalls)}`, `คุยกับ AI ${m.conversation.calls} รอบ${failed(m.conversation.failedCalls)}`];
  if (m.eval.calls > 0) lines.push(`ทดสอบเทียบโมเดล ${m.eval.calls} ครั้ง${failed(m.eval.failedCalls)}`);
  return lines;
}

const unfinishedLine = (m: AiSpendSummary["thisMonth"]) => (m.unfinishedCalls > 0 ? `ยังไม่รู้ผล ${m.unfinishedCalls} ครั้ง (นับที่ราคาสูงสุด)` : null);

function learnerLine(l: LearnerSpend): string {
  const who = l.kind === "removed" ? REMOVED_LEARNERS : l.name || "ผู้เรียนที่ไม่มีชื่อ";
  return `${who}: ${formatUsd(l.costMicroUsd)}, ตรวจงานเขียน ${l.writingCalls} ครั้ง, คุยกับ AI ${l.conversationCalls} รอบ`;
}

/** The list is for a household: more than one account, or rows that are no current learner's. */
const showList = (s: HouseholdSpendSummary) => s.learners.filter((l) => l.kind !== "removed").length > 1 || s.learners.some((l) => l.kind === "removed");

function householdText(s: HouseholdSpendSummary): AiSpendText {
  const m = s.thisMonth;
  let cap: string;
  let capNote: AiSpendText["capNote"];
  if (s.capMicroUsd === null) {
    cap = "ไม่ได้ตั้งวงเงินของแอป";
    capNote = { text: "วงเงินของบัญชีใน Claude Console ยังใช้ตามปกติ", tone: "muted" };
  } else if (s.capReached) {
    cap = `วงเงินของแอป ${formatUsd(s.capMicroUsd, "down")}`;
    capNote = CAP_REACHED;
  } else {
    const left = s.leftMicroUsd ?? 0;
    cap = `วงเงินของแอป ${formatUsd(s.capMicroUsd, "down")} ${left > 0 && left < CENT ? "เหลือไม่ถึง $0.01" : `เหลือ ${formatUsd(left, "down")}`}`;
    capNote = null;
  }
  const list = showList(s);
  const learners = list ? s.learners.map(learnerLine) : [];
  if (list && m.eval.calls > 0) learners.push(`ทดสอบเทียบโมเดล: ${formatUsd(m.eval.costMicroUsd)}, ${m.eval.calls} ครั้ง`);
  return {
    total: `${list ? "ทั้งบ้านใช้ไปเดือนนี้" : "ใช้ไปเดือนนี้"} ${formatUsd(m.totalMicroUsd)}`,
    features: list ? [] : featureLines(m),
    learners,
    cap,
    capNote,
    unfinished: unfinishedLine(m),
    lastMonth: `${list ? "เดือนที่แล้วทั้งบ้าน" : "เดือนที่แล้ว"} ${formatUsd(s.lastMonth.totalMicroUsd)}`,
    note: NOTE,
  };
}

function ownText(s: LearnerSpendSummary): AiSpendText {
  return {
    total: `คุณใช้ไปเดือนนี้ ${formatUsd(s.thisMonth.totalMicroUsd)}`,
    features: featureLines(s.thisMonth),
    learners: [],
    // the Console is the owner's account: no hint about it here
    cap: s.capSet ? SHARED_CAP : "ไม่ได้ตั้งวงเงินของแอป",
    capNote: s.capSet && s.capReached ? CAP_REACHED : null,
    unfinished: unfinishedLine(s.thisMonth),
    lastMonth: `เดือนที่แล้วคุณใช้ ${formatUsd(s.lastMonth.totalMicroUsd)}`,
    note: NOTE,
  };
}

export function aiSpendText(s: AiSpendSummary): AiSpendText {
  return s.view === "household" ? householdText(s) : ownText(s);
}
