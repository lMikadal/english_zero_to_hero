// The most one full conversation can cost (docs/plans/ai-plan.md 3.10), without any network: the sum over the 8 turns
// of pricing.ts maxCallCostMicroUsd (estimated input + the full max_tokens, at the highest known rate when a fallback
// model may answer), each turn with the longest history the contract allows. The lines are filled with `<`, the
// character that costs the most in the estimate (escaped to < inside the JSON: 6 characters = 2 tokens). The
// handler's in-flight marker uses the same function on the real request, so this is the same pessimism, at its maximum.
import type { CefrLevel } from "@/lib/content/schema";
import { CONVERSATION_MAX_AI_CHARS, CONVERSATION_MAX_MESSAGE_CHARS, CONVERSATION_MAX_TURNS, type ConversationLine } from "@/lib/conversation/contract";
import type { AiModel } from "../config";
import type { CompleteRequest } from "../port";
import { maxCallCostMicroUsd } from "../pricing";
import { buildConversationRequest } from "./prompt";

export type ConversationContext = { scenario: string; aiRole: string; goals: readonly string[]; level: CefrLevel; targetWords: readonly string[] };

/** Turn `turnIndex` (0-based) with every earlier line and the message at full length. */
export function worstCaseTurnRequest(model: AiModel, turnIndex: number, ctx: ConversationContext): CompleteRequest {
  if (turnIndex < 0 || turnIndex >= CONVERSATION_MAX_TURNS) throw new RangeError(`turnIndex must be 0 to ${CONVERSATION_MAX_TURNS - 1}`);
  const learner = "<".repeat(CONVERSATION_MAX_MESSAGE_CHARS);
  const ai = "<".repeat(CONVERSATION_MAX_AI_CHARS);
  const history: ConversationLine[] = Array.from({ length: turnIndex }, () => [{ role: "learner" as const, text: learner }, { role: "ai" as const, text: ai }]).flat();
  return buildConversationRequest({ model, ...ctx, history, message: learner });
}

export function worstCaseConversationCostMicroUsd(model: AiModel, ctx: ConversationContext): number {
  let total = 0;
  for (let t = 0; t < CONVERSATION_MAX_TURNS; t++) total += maxCallCostMicroUsd(worstCaseTurnRequest(model, t, ctx));
  return total;
}
