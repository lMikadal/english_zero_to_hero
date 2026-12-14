// The pessimistic spend bounds of the AI routes per model (docs/plans/ai-plan.md 3.10), computed from pricing.ts, the
// rate limits and the worst-case requests: the most expensive single call, one full conversation, one hour at the hourly
// limit (every call at the most expensive one) and a 30-day month of such hours. Upper bounds, not forecasts.
// Without AI_MONTHLY_CAP_USD (or a spend limit in the Claude Console) the hourly limits are the only bound.
// spend-bounds.test.ts checks that the contexts cost at least as much as any real content, and that the plan holds
// exactly spendBoundsTable().
import { CONVERSATION_MAX_TURNS } from "@/lib/conversation/contract";
import { AI_MODELS, type AiModel } from "./config";
import { type ConversationContext, worstCaseConversationCostMicroUsd, worstCaseTurnRequest } from "./conversation/cost";
import { maxCallCostMicroUsd } from "./pricing";
import { AI_HOURLY_LIMITS } from "./rate-limit";
import { type WritingContext, worstCaseWritingRequest } from "./writing/cost";

export const HOURS_PER_MONTH = 24 * 30;

/** ASCII fillers, each at least as costly as the longest of its kind in content/ (checked by the test). */
export const BOUND_CONTEXTS: { conversation: ConversationContext; writing: WritingContext } = {
  conversation: { scenario: "s".repeat(200), aiRole: "r".repeat(80), goals: Array<string>(6).fill("g".repeat(80)), level: "B1", targetWords: Array<string>(12).fill("w".repeat(15)) },
  writing: { prompt: "p".repeat(450), level: "B1", targetWords: ["w".repeat(15)] },
};

export type FeatureBounds = { call: number; hour: number; month: number };

export function spendBounds(model: AiModel): { conversation: FeatureBounds & { conversation: number }; writing: FeatureBounds } {
  const turn = maxCallCostMicroUsd(worstCaseTurnRequest(model, CONVERSATION_MAX_TURNS - 1, BOUND_CONTEXTS.conversation));
  const write = maxCallCostMicroUsd(worstCaseWritingRequest(model, BOUND_CONTEXTS.writing));
  const convHour = AI_HOURLY_LIMITS.conversation * turn;
  const writeHour = AI_HOURLY_LIMITS.writing * write;
  return {
    conversation: { call: turn, conversation: worstCaseConversationCostMicroUsd(model, BOUND_CONTEXTS.conversation), hour: convHour, month: HOURS_PER_MONTH * convHour },
    writing: { call: write, hour: writeHour, month: HOURS_PER_MONTH * writeHour },
  };
}

const usd = (micro: number) => `$${(micro / 1_000_000).toFixed(4)}`;

/** The markdown table of the plan (3.10). */
export function spendBoundsTable(): string {
  const lines = [
    `| ฟีเจอร์ | โมเดล | การเรียกที่แพงที่สุด | บทสนทนาเต็ม ${CONVERSATION_MAX_TURNS} รอบ | หนึ่งชั่วโมงเต็มขีด | 30 วันที่อัตรานั้น |`,
    "|---|---|---|---|---|---|",
  ];
  for (const model of AI_MODELS) {
    const b = spendBounds(model).conversation;
    lines.push(`| บทสนทนา (${AI_HOURLY_LIMITS.conversation}/ชม.) | ${model} | ${usd(b.call)} | ${usd(b.conversation)} | ${usd(b.hour)} | ${usd(b.month)} |`);
  }
  for (const model of AI_MODELS) {
    const b = spendBounds(model).writing;
    lines.push(`| ตรวจงานเขียน (${AI_HOURLY_LIMITS.writing}/ชม.) | ${model} | ${usd(b.call)} | - | ${usd(b.hour)} | ${usd(b.month)} |`);
  }
  return lines.join("\n");
}
