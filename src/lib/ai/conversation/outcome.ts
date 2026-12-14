// What a conversation turn's port result means (docs/plans/ai-plan.md 3.5, 3.6, 3.10). Pure.
// - `reply`: what the learner gets: the validated turn with the server's own `done` and `turnsLeft`, or an error code.
//   `done` is true exactly on the last learner turn, whatever the model wrote (the model has no say in it).
// - `ledger`: what ai_calls records. An answer that fails the schema or its rules was still billed, so it is recorded
//   with its usage as `ai_unavailable` (as the writing check: the ledger's outcomes are the port's codes) while the
//   learner sees `ai_invalid_output`. No retry: one call per request.
import { CONVERSATION_MAX_TURNS, type ConversationTurn } from "@/lib/conversation/contract";
import type { AiErrorCode, CompleteResult } from "../port";
import { parseConversationReply } from "./schema";

export type ConversationReplyResult = ConversationTurn | { ok: false; code: AiErrorCode | "ai_invalid_output" };

export function interpretConversationResult(result: CompleteResult, ctx: { learnerMessage: string; turnIndex: number }): { reply: ConversationReplyResult; ledger: CompleteResult } {
  if (result.kind === "error") return { reply: { ok: false, code: result.code }, ledger: result };
  const lastTurn = ctx.turnIndex + 1 >= CONVERSATION_MAX_TURNS;
  const parsed = result.parsed === undefined ? null : parseConversationReply(result.parsed, { learnerMessage: ctx.learnerMessage, lastTurn });
  if (parsed?.ok) {
    const { reply, replyTh, correction, tipsTh } = parsed.reply;
    return { reply: { ok: true, reply, replyTh, correction, tipsTh, done: lastTurn, turnsLeft: Math.max(0, CONVERSATION_MAX_TURNS - ctx.turnIndex - 1) }, ledger: result };
  }
  return { reply: { ok: false, code: "ai_invalid_output" }, ledger: { kind: "error", code: "ai_unavailable", usage: result.usage, model: result.model } };
}
