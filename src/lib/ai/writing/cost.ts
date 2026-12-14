// The most one writing check can cost (docs/plans/ai-plan.md 3.10), without any network: pricing.ts
// maxCallCostMicroUsd of a request whose learner text is the longest the route accepts, made of the most expensive
// character (conversation/cost.ts WORST_CASE_CHAR), with a task prompt and target words at least as costly as any in
// content/ (src/lib/ai/spend-bounds.test.ts checks that).
import type { CefrLevel } from "@/lib/content/schema";
import type { AiModel } from "../config";
import { WORST_CASE_CHAR } from "../conversation/cost";
import type { CompleteRequest } from "../port";
import { buildWritingRequest, WRITING_MAX_TEXT_CHARS } from "./prompt";

export type WritingContext = { prompt: string; level: CefrLevel; targetWords: readonly string[] };

export function worstCaseWritingRequest(model: AiModel, ctx: WritingContext): CompleteRequest {
  return buildWritingRequest({ model, ...ctx, learnerText: WORST_CASE_CHAR.repeat(WRITING_MAX_TEXT_CHARS) });
}
