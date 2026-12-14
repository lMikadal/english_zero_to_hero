// The browser side of POST /api/ai/conversation (docs/plans/ai-plan.md 3.5, 3.6, 3.10, PR 8). Client-safe.
// The server keeps no text (plan 3.8): the transcript lives in the chat's React state only and is sent back as the history.
// Never through the offline queue (plan 1 item 4, D5). The caller (AiChat) checks the network first, keeps one request at
// a time and sends only on the learner's tap or Enter; nothing here retries.
import { browserFetch, busyText, dayOfExerciseId, isObject, postJson, SHARED_TEXT, type FetchLike } from "@/lib/ai-ui/route-client";
import {
  API_CONVERSATION, CONVERSATION_ERROR_CODES, CONVERSATION_MAX_AI_CHARS, CONVERSATION_MAX_HISTORY, CONVERSATION_MAX_TOTAL_CHARS,
  CONVERSATION_MAX_TURNS, conversationRequestSchema, learnerTurnsIn,
  type ConversationErrorCode, type ConversationLine, type ConversationRequest, type ConversationTurn,
} from "./contract";

/** The route's codes, plus what the browser finds itself: offline, no usable answer, a request the route would refuse. */
export const CHAT_PROBLEMS = [...CONVERSATION_ERROR_CODES, "offline", "network", "invalid_request"] as const;
export type ChatProblem = (typeof CHAT_PROBLEMS)[number];

export type ChatOutcome =
  | { kind: "ok"; turn: ConversationTurn }
  | { kind: "error"; code: ChatProblem; retryAfterSeconds?: number };

/** Sends one turn; `signal` aborts it (the step went away). Never throws. */
export type SendConversationTurn = (request: ConversationRequest, signal: AbortSignal) => Promise<ChatOutcome>;

/**
 * The request for the next learner message: the history is the local transcript as it is (learner first, alternating,
 * ending on ai), checked against the route's own schema before anything is sent. A conversation that is used up (8 learner
 * turns) or would pass the contract's total is `conversation_over`: the chat ends instead of sending something the route
 * refuses.
 */
export function buildConversationRequest(
  exerciseId: string, history: readonly ConversationLine[], message: string,
): { ok: true; request: ConversationRequest } | { ok: false; code: "conversation_over" | "invalid_request" } {
  const text = message.trim();
  const total = history.reduce((n, l) => n + l.text.length, text.length);
  if (learnerTurnsIn(history) >= CONVERSATION_MAX_TURNS || history.length >= CONVERSATION_MAX_HISTORY || total > CONVERSATION_MAX_TOTAL_CHARS) {
    return { ok: false, code: "conversation_over" };
  }
  const parsed = conversationRequestSchema.safeParse({ day: dayOfExerciseId(exerciseId), exerciseId, history, message: text });
  return parsed.success ? { ok: true, request: parsed.data } : { ok: false, code: "invalid_request" };
}

const isText = (v: unknown): v is string => typeof v === "string";

/** The server validated the turn already; this makes sure the screen gets the shape it draws and the reply can go back. */
function isTurn(v: Record<string, unknown>): boolean {
  if (!isText(v.reply) || v.reply.trim() === "" || v.reply.trim().length > CONVERSATION_MAX_AI_CHARS || !isText(v.replyTh)) return false;
  const c = v.correction;
  if (c !== null && !(isObject(c) && isText(c.original) && isText(c.fix) && isText(c.explainTh))) return false;
  if (!Array.isArray(v.tipsTh) || !v.tipsTh.every(isText) || typeof v.done !== "boolean") return false;
  return Number.isInteger(v.turnsLeft) && (v.turnsLeft as number) >= 0 && (v.turnsLeft as number) <= CONVERSATION_MAX_TURNS;
}

const isRouteCode = (v: unknown): v is ConversationErrorCode => (CONVERSATION_ERROR_CODES as readonly unknown[]).includes(v);

export function postConversationTurn(fetchImpl: FetchLike = browserFetch): SendConversationTurn {
  return async (request, signal) => {
    const res = await postJson(fetchImpl, API_CONVERSATION, request, signal);
    if (res === null) return { kind: "error", code: "network" };
    const { body } = res;
    if (res.ok && isObject(body) && body.ok === true) {
      if (!isTurn(body)) return { kind: "error", code: "ai_invalid_output" };
      const { reply, replyTh, correction, tipsTh, done, turnsLeft } = body as ConversationTurn;
      return { kind: "ok", turn: { ok: true, reply: reply.trim(), replyTh, correction, tipsTh, done, turnsLeft } };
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

const NOT_ANSWERED = "AI ตอบข้อความนี้ไม่ได้ ลองส่งใหม่ หรือพิมพ์ใหม่";
const NOT_THIS_ONE = "ข้อนี้คุยกับ AI ไม่ได้";

/** The learner's message for each problem: the plan's wording (3.6) where it applies to a conversation. */
const TEXT: Record<ChatProblem, string> = {
  ai_not_configured: "ตอนนี้ยังคุยกับ AI ไม่ได้ (ยังไม่ได้ตั้งค่า)",
  ai_billing: SHARED_TEXT.ai_billing,
  ai_cap_reached: SHARED_TEXT.ai_cap_reached,
  ai_busy: SHARED_TEXT.ai_busy,
  ai_unavailable: SHARED_TEXT.unreachable,
  ai_timeout: SHARED_TEXT.unreachable,
  ai_refused: NOT_ANSWERED,
  ai_truncated: NOT_ANSWERED,
  ai_invalid_output: NOT_ANSWERED,
  unknown_exercise: NOT_THIS_ONE,
  not_roleplay_exercise: NOT_THIS_ONE,
  invalid_request: NOT_THIS_ONE,
  locked_day: "บทนี้ยังไม่เปิด จึงคุยกับ AI ไม่ได้",
  conversation_over: "ครบรอบที่คุยได้แล้ว",
  offline: SHARED_TEXT.offline,
  network: SHARED_TEXT.unreachable,
};

export function chatProblemText(code: ChatProblem, retryAfterSeconds?: number): string {
  return code === "ai_busy" ? busyText(retryAfterSeconds) : TEXT[code];
}

/** Whether trying again can help: the network, a busy or failed API, an answer that could not be used. Never automatic. */
const RETRY = new Set<ChatProblem>(["ai_busy", "ai_unavailable", "ai_timeout", "ai_refused", "ai_truncated", "ai_invalid_output", "network", "offline"]);
export const chatCanRetry = (code: ChatProblem): boolean => RETRY.has(code);
