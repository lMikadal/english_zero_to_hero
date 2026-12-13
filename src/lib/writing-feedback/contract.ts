// The contract of POST /api/ai/writing-feedback (docs/plans/ai-plan.md 3.4, 3.6), shared by the server and the exercise
// screens of PR 6. Client-safe: must not import node:*, src/db, the content loader or the AI config/client.
// The request names the exercise only: the prompt, level and target words the model sees come from content/ on the
// server, and the model from the config. The strict schema refuses any other field (a client-sent prompt or model).
// Advice only (plan D2): the answer never changes a score, a weak point, progress, the level or rewards.
import { z } from "zod";
import type { WritingFeedback } from "@/lib/ai/writing/schema";

export const API_WRITING_FEEDBACK = "/api/ai/writing-feedback";

/** The longest text the route checks, after trimming: the prompt builder's own limit (plan 1 item 7). */
export const WRITING_FEEDBACK_MAX_CHARS = 1500;

/** A lesson exercise id (`dXXX-<skill>-NN`); checkpoint exercises are not checked by AI. */
const LESSON_EXERCISE_ID = /^d\d{3}-(pron|listen|speak|read|write|vocab)-\d{2}$/;

export const writingFeedbackRequestSchema = z.strictObject({
  day: z.number().int().min(1).max(365),
  exerciseId: z.string().regex(LESSON_EXERCISE_ID),
  text: z.string().trim().min(1).max(WRITING_FEEDBACK_MAX_CHARS),
});
export type WritingFeedbackRequest = z.infer<typeof writingFeedbackRequestSchema>;

/**
 * Error codes with their HTTP status (plan 3.6):
 * - `ai_not_configured` 503: the feature is off (no key, not switched on, no model, a bad setting) or the key is refused
 *   by the API (401/403). The button should not exist then (writingFeedbackAvailable).
 * - `ai_billing` 402: the account is out of credit or at the spend limit set in the Claude Console.
 * - `ai_cap_reached` 429: this month's spend reached AI_MONTHLY_CAP_USD.
 * - `ai_busy` 429: the app's rate limit (a check is already running, or 20 in the last hour; with Retry-After seconds)
 *   or the API's (429/529).
 * - `ai_unavailable`, `ai_timeout` 502: the API failed or did not answer in time.
 * - `ai_refused`, `ai_truncated`, `ai_invalid_output` 502: the model refused, ran out of tokens, or answered something
 *   that fails the schema or its consistency rules (it is not shown; no automatic retry).
 * - `unknown_exercise` 404: no such exercise in that day's lesson. `not_writing_exercise` 400: not free_write or
 *   use_in_sentence. `locked_day` 403: a day the learner may not open yet.
 * A body that fails the schema is 400 `{ error: "invalid_body" }` (the shared route shape, runJsonRoute).
 */
const STATUS = {
  ai_not_configured: 503,
  ai_billing: 402,
  ai_cap_reached: 429,
  ai_busy: 429,
  ai_unavailable: 502,
  ai_timeout: 502,
  ai_refused: 502,
  ai_truncated: 502,
  ai_invalid_output: 502,
  unknown_exercise: 404,
  not_writing_exercise: 400,
  locked_day: 403,
} as const;
export type WritingFeedbackErrorCode = keyof typeof STATUS;
export type WritingFeedbackStatus = (typeof STATUS)[WritingFeedbackErrorCode];
export const WRITING_FEEDBACK_ERROR_CODES = Object.keys(STATUS) as WritingFeedbackErrorCode[];

export function writingFeedbackStatus(code: WritingFeedbackErrorCode): WritingFeedbackStatus {
  return STATUS[code];
}

/** `feedback` is the model's answer after the server validated it (schema + consistency rules); nothing else is sent. */
export type WritingFeedbackResponse = { ok: true; feedback: WritingFeedback } | { ok: false; code: WritingFeedbackErrorCode };
