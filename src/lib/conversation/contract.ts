// The contract of POST /api/ai/conversation (docs/plans/ai-plan.md 3.5, 3.6, 3.10), shared by the server and the chat
// step of PR 8. Client-safe: must not import node:*, src/db, the content loader or the AI config/client.
// The server is stateless: no conversation text is stored (privacy, plan 3.8), so the client sends the history. The
// server therefore bounds and distrusts it: the schema below caps every line, the total and the number of lines, and
// enforces learner-first alternation; the learner lines in the history decide the turn; a request after the last turn is
// refused without a call (conversation_over). Every line (the "ai" ones too: a client can forge them) reaches the model
// as data inside one delimited block, never as an assistant turn (src/lib/ai/conversation/prompt.ts).
// Practice only (plan D2): an answer never changes a score, a weak point, progress, the level or rewards.
import { z } from "zod";

export const API_CONVERSATION = "/api/ai/conversation";

/** Learner turns per conversation (plan D4). */
export const CONVERSATION_MAX_TURNS = 8;
/** One learner message, after trimming (plan D4). */
export const CONVERSATION_MAX_MESSAGE_CHARS = 300;
/** The longest reply the server ever returns (src/lib/ai/conversation/schema.ts), so the longest real "ai" line. */
export const CONVERSATION_MAX_AI_CHARS = 200;
/** Every finished turn is one learner line and one ai line. 16 lines = the 8 turns are used up (conversation_over). */
export const CONVERSATION_MAX_HISTORY = 2 * CONVERSATION_MAX_TURNS;
/** History + message: the longest real conversation (7 full turns + the 8th message). Anything longer was forged. */
export const CONVERSATION_MAX_TOTAL_CHARS = (CONVERSATION_MAX_TURNS - 1) * (CONVERSATION_MAX_MESSAGE_CHARS + CONVERSATION_MAX_AI_CHARS) + CONVERSATION_MAX_MESSAGE_CHARS;

/** A lesson exercise id (`dXXX-<skill>-NN`); roleplays are lesson exercises only. */
const LESSON_EXERCISE_ID = /^d\d{3}-(pron|listen|speak|read|write|vocab)-\d{2}$/;

const learnerLine = z.strictObject({ role: z.literal("learner"), text: z.string().trim().min(1).max(CONVERSATION_MAX_MESSAGE_CHARS) });
const aiLine = z.strictObject({ role: z.literal("ai"), text: z.string().trim().min(1).max(CONVERSATION_MAX_AI_CHARS) });
const line = z.discriminatedUnion("role", [learnerLine, aiLine]);
export type ConversationLine = z.infer<typeof line>;

export const conversationRequestSchema = z
  .strictObject({
    day: z.number().int().min(1).max(365),
    exerciseId: z.string().regex(LESSON_EXERCISE_ID),
    history: z.array(line).max(CONVERSATION_MAX_HISTORY),
    message: z.string().trim().min(1).max(CONVERSATION_MAX_MESSAGE_CHARS),
  })
  .superRefine((r, ctx) => {
    // learner, ai, learner, ai ...: the history holds whole turns only, the learner always opens
    r.history.forEach((l, i) => {
      if (l.role !== (i % 2 === 0 ? "learner" : "ai")) ctx.addIssue({ code: "custom", path: ["history", i, "role"], message: "the history must alternate learner, ai, starting with the learner" });
    });
    if (r.history.length % 2 !== 0) ctx.addIssue({ code: "custom", path: ["history"], message: "the history must end with an ai line" });
    const total = r.history.reduce((n, l) => n + l.text.length, r.message.length);
    if (total > CONVERSATION_MAX_TOTAL_CHARS) ctx.addIssue({ code: "custom", path: ["history"], message: `the conversation is longer than ${CONVERSATION_MAX_TOTAL_CHARS} characters` });
  });
export type ConversationRequest = z.infer<typeof conversationRequestSchema>;

/** The learner turns already done: the history decides the turn (0-based index of this request = this number). */
export function learnerTurnsIn(history: readonly ConversationLine[]): number {
  return history.filter((l) => l.role === "learner").length;
}

/**
 * Error codes with their HTTP status (plan 3.6, the writing route's, plus two):
 * - `ai_not_configured` 503: the feature is off (no key, not switched on, no model, a bad setting) or the key is refused.
 * - `ai_billing` 402, `ai_cap_reached` 429, `ai_busy` 429 (with Retry-After seconds when it is the app's own limit).
 * - `ai_unavailable`, `ai_timeout`, `ai_refused`, `ai_truncated`, `ai_invalid_output` 502.
 * - `unknown_exercise` 404, `not_roleplay_exercise` 400, `locked_day` 403.
 * - `conversation_over` 409: the history already holds the 8 learner turns; nothing was called.
 * A body that fails the schema (bounds, alternation, an unknown field) is 400 `{ error: "invalid_body" }` (runJsonRoute).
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
  not_roleplay_exercise: 400,
  locked_day: 403,
  conversation_over: 409,
} as const;
export type ConversationErrorCode = keyof typeof STATUS;
export const CONVERSATION_ERROR_CODES = Object.keys(STATUS) as ConversationErrorCode[];

export function conversationStatus(code: ConversationErrorCode): (typeof STATUS)[ConversationErrorCode] {
  return STATUS[code];
}

/** At most one gentle correction of the learner's last message: `original` occurs in it. Plain text only (PR 8). */
export type ConversationCorrection = { original: string; fix: string; explainTh: string };

/**
 * `reply` (English, at most CONVERSATION_MAX_AI_CHARS) is what the client sends back as the next "ai" line; `replyTh`
 * is its Thai gloss. `tipsTh`: up to 3 Thai tips on the last turn, empty before. `done` and `turnsLeft` are the server's,
 * never the model's. Every string is model output: render it as plain text, never as HTML or markdown.
 */
export type ConversationTurn = {
  ok: true;
  reply: string;
  replyTh: string;
  correction: ConversationCorrection | null;
  tipsTh: string[];
  done: boolean;
  turnsLeft: number;
};
export type ConversationResponse = ConversationTurn | { ok: false; code: ConversationErrorCode };
