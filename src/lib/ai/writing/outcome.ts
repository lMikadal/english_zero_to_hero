// What a writing check's port result means (docs/plans/ai-plan.md 3.4, 3.6). Pure.
// - `reply`: what the learner gets: the validated feedback, or an error code.
// - `ledger`: what ai_calls records. An answer that fails the schema or its consistency rules was still billed, so it is
//   recorded with its usage as `ai_unavailable` (the outcome the port gives a JSON answer that does not parse; the
//   ledger's outcome list is the port's codes) while the learner sees `ai_invalid_output`. No retry: one call per request.
import type { CompleteResult } from "../port";
import { parseWritingFeedback, type WritingFeedback } from "./schema";
import type { AiErrorCode } from "../port";

export type WritingReply = { ok: true; feedback: WritingFeedback } | { ok: false; code: AiErrorCode | "ai_invalid_output" };

export function interpretWritingResult(result: CompleteResult, learnerText: string): { reply: WritingReply; ledger: CompleteResult } {
  if (result.kind === "error") return { reply: { ok: false, code: result.code }, ledger: result };
  const parsed = result.parsed === undefined ? null : parseWritingFeedback(result.parsed, learnerText);
  if (parsed?.ok) return { reply: { ok: true, feedback: parsed.feedback }, ledger: result };
  return { reply: { ok: false, code: "ai_invalid_output" }, ledger: { kind: "error", code: "ai_unavailable", usage: result.usage, model: result.model } };
}
