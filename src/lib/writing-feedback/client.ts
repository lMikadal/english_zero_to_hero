// The browser side of POST /api/ai/writing-feedback (docs/plans/ai-plan.md 3.6, 3.9, PR 6). Client-safe.
// Never through the offline queue (plan 1 item 4, D5): a check that waits in a queue is no use to the learner, and sending
// it again later costs money again. The caller checks the network first and keeps one request at a time (AiFeedback).
import type { WritingFeedback } from "@/lib/ai/writing/schema";
import { browserFetch, busyText, dayOfExerciseId, isObject, postJson, SHARED_TEXT, type FetchLike } from "@/lib/ai-ui/route-client";
import {
  API_WRITING_FEEDBACK, WRITING_FEEDBACK_ERROR_CODES, WRITING_FEEDBACK_MAX_CHARS, writingFeedbackRequestSchema,
  type WritingFeedbackErrorCode, type WritingFeedbackRequest,
} from "./contract";

/** The route's codes, plus what the browser finds itself: offline, no usable answer, a text too long, a request the route refuses. */
export const FEEDBACK_PROBLEMS = [...WRITING_FEEDBACK_ERROR_CODES, "offline", "network", "too_long", "invalid_request"] as const;
export type FeedbackProblem = (typeof FEEDBACK_PROBLEMS)[number];

export type FeedbackOutcome =
  | { kind: "ok"; feedback: WritingFeedback }
  | { kind: "error"; code: FeedbackProblem; retryAfterSeconds?: number };

/** Sends one request; `signal` aborts it (the screen went away). Never throws. */
export type SendWritingFeedback = (request: WritingFeedbackRequest, signal: AbortSignal) => Promise<FeedbackOutcome>;

export type { FetchLike } from "@/lib/ai-ui/route-client";
export { dayOfExerciseId };

/** The request for the learner's text, checked against the route's own schema before anything is sent. */
export function buildFeedbackRequest(
  exerciseId: string, text: string,
): { ok: true; request: WritingFeedbackRequest } | { ok: false; code: "too_long" | "invalid_request" } {
  if (text.trim().length > WRITING_FEEDBACK_MAX_CHARS) return { ok: false, code: "too_long" };
  const parsed = writingFeedbackRequestSchema.safeParse({ day: dayOfExerciseId(exerciseId), exerciseId, text });
  return parsed.success ? { ok: true, request: parsed.data } : { ok: false, code: "invalid_request" };
}

const VERDICTS = ["correct", "minor_errors", "needs_work", "not_checked"];
const ISSUES = ["none", "empty", "not_english", "off_topic", "inappropriate"];
const TYPES = ["grammar", "spelling", "word_choice", "word_order", "punctuation", "missing_word", "extra_word"];

/** The server validated the answer already; this only makes sure the screen gets the shape it draws (strings stay strings). */
function isFeedback(v: unknown): v is WritingFeedback {
  if (!isObject(v)) return false;
  if (!VERDICTS.includes(v.verdict as string) || !ISSUES.includes(v.inputIssue as string)) return false;
  if (typeof v.corrected !== "string" || typeof v.praiseTh !== "string" || !Array.isArray(v.errors)) return false;
  return v.errors.every((e) => isObject(e) && typeof e.original === "string" && typeof e.fix === "string" &&
    typeof e.explainTh === "string" && TYPES.includes(e.type as string));
}

const isRouteCode = (v: unknown): v is WritingFeedbackErrorCode => (WRITING_FEEDBACK_ERROR_CODES as readonly unknown[]).includes(v);

export function postWritingFeedback(fetchImpl: FetchLike = browserFetch): SendWritingFeedback {
  return async (request, signal) => {
    const res = await postJson(fetchImpl, API_WRITING_FEEDBACK, request, signal);
    if (res === null) return { kind: "error", code: "network" };
    const { body } = res;
    if (res.ok && isObject(body) && body.ok === true) {
      return isFeedback(body.feedback) ? { kind: "ok", feedback: body.feedback } : { kind: "error", code: "ai_invalid_output" };
    }
    if (res.status === 400 && isObject(body) && body.error === "invalid_body") return { kind: "error", code: "invalid_request" };
    if (isObject(body) && body.ok === false && isRouteCode(body.code)) {
      return body.code === "ai_busy" && res.retryAfterSeconds !== undefined
        ? { kind: "error", code: "ai_busy", retryAfterSeconds: res.retryAfterSeconds }
        : { kind: "error", code: body.code };
    }
    return { kind: "error", code: "network" };
  };
}

const UNREACHABLE = SHARED_TEXT.unreachable;
const NOT_CHECKED = "ตรวจข้อนี้ไม่ได้ ลองใหม่";
const NOT_THIS_ONE = "ข้อนี้ให้ AI ตรวจไม่ได้";

/** The learner's message for each problem: the plan's wording (3.6) where it gives one. */
const TEXT: Record<FeedbackProblem, string> = {
  ai_not_configured: "ตอนนี้ยังใช้ AI ตรวจไม่ได้ (ยังไม่ได้ตั้งค่า)",
  ai_billing: SHARED_TEXT.ai_billing,
  ai_cap_reached: SHARED_TEXT.ai_cap_reached,
  ai_busy: SHARED_TEXT.ai_busy,
  ai_unavailable: UNREACHABLE,
  ai_timeout: UNREACHABLE,
  ai_refused: NOT_CHECKED,
  ai_truncated: NOT_CHECKED,
  ai_invalid_output: NOT_CHECKED,
  unknown_exercise: NOT_THIS_ONE,
  not_writing_exercise: NOT_THIS_ONE,
  invalid_request: NOT_THIS_ONE,
  locked_day: "บทนี้ยังไม่เปิด จึงให้ AI ตรวจไม่ได้",
  offline: SHARED_TEXT.offline,
  network: UNREACHABLE,
  too_long: `ข้อความยาวเกิน ${WRITING_FEEDBACK_MAX_CHARS.toLocaleString("en-US")} ตัวอักษร AI ตรวจได้ไม่เกินนี้`,
};

export function problemText(code: FeedbackProblem, retryAfterSeconds?: number): string {
  return code === "ai_busy" ? busyText(retryAfterSeconds) : TEXT[code];
}

/** Whether trying again can help: the network, a busy or failed API, an answer that could not be used. */
const RETRY = new Set<FeedbackProblem>(["ai_busy", "ai_unavailable", "ai_timeout", "ai_refused", "ai_truncated", "ai_invalid_output", "network", "offline"]);
export const canRetry = (code: FeedbackProblem): boolean => RETRY.has(code);
