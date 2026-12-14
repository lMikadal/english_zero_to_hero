// POST /api/ai/conversation (docs/plans/ai-plan.md 3.5, 3.6, 3.7, 3.8, 3.10): one turn of "คุยต่อกับ AI" at the end of a
// roleplay exercise: Claude answers in the roleplay's role. PRACTICE ONLY (plan D2): the only table it writes is
// ai_calls (numbers), never attempts, progress, SRS, weak points, the profile or rewards. Never through the offline queue
// (plan 1 item 4).
//
// Stateless: no conversation text is stored (plan 3.8), so the client sends the history, and the server distrusts it:
// the contract bounds it (lines, characters, learner-first alternation, src/lib/conversation/contract.ts), the learner
// lines in it decide the turn, a request after the last turn is refused without a call (conversation_over), every line
// reaches the model as data in one delimited block (src/lib/ai/conversation/prompt.ts), and `done` is the server's.
// A client can still restart a conversation by sending a shorter history; that is the same as starting a new one, and
// the hourly limit (AI_HOURLY_LIMITS.conversation) bounds both.
//
// Order: body (strict) -> feature on (else ai_not_configured, no database) -> conversation_over (no database) -> the
// roleplay from content/ (scenario, role, goals, level, the lesson's words) -> the shared gated call (src/lib/server/
// ai-call.ts: day, rate limit, cap, in-flight row, call with deadline, ledger) -> validation -> the answer.
//
// Privacy: the learner's and the model's text go to and come from the API only: not stored, not logged (failures log
// feature, model, outcome, turn, tokens and latency), and the response is no-store (runJsonRoute).
import { cannedPartnerPort } from "@/lib/ai/conversation/dev-fake";
import { interpretConversationResult } from "@/lib/ai/conversation/outcome";
import { buildConversationRequest } from "@/lib/ai/conversation/prompt";
import { createClaudeClient, type ClaudeClientOptions } from "@/lib/ai/client";
import { aiApiKey, readAiConfig, type AiEnv } from "@/lib/ai/config";
import type { ClaudePort } from "@/lib/ai/port";
import { findExercise } from "@/lib/attempts/derive";
import type { Checkpoint } from "@/lib/content/checkpoint-schema";
import { getCheckpoint, getLesson, getVocabEntry } from "@/lib/content/repo";
import type { Lesson, VocabItem } from "@/lib/content/schema";
import {
  CONVERSATION_MAX_TURNS,
  conversationRequestSchema,
  conversationStatus,
  learnerTurnsIn,
  type ConversationErrorCode,
  type ConversationResponse,
} from "@/lib/conversation/contract";
import { errorName, gatedAiCall } from "./ai-call";
import type { HandlerDeps } from "./attempts-handler";

/** Where the roleplay comes from; a test seam (default: the content files). */
export type ConversationContent = {
  getLesson(day: number): Lesson | null;
  getCheckpoint(afterDay: number): Checkpoint | null;
  getVocab(id: string): VocabItem | null;
};
const repoContent: ConversationContent = { getLesson: (d) => getLesson(d), getCheckpoint: (d) => getCheckpoint(d), getVocab: (id) => getVocabEntry(id) };

export type ConversationDeps = HandlerDeps & {
  /** default process.env */
  env?: AiEnv;
  /** default: the real client, or the canned partner with AI_CLIENT=fake (never in production) */
  port?: ClaudePort;
  content?: ConversationContent;
  /** the wall clock (default: Date), as in the writing route */
  clock?: () => Date;
};

export type ConversationResult =
  | { status: number; body: ConversationResponse; headers?: Record<string, string> }
  | { status: 400; body: { error: "invalid_body" } };

const fail = (code: ConversationErrorCode, headers?: Record<string, string>): ConversationResult =>
  headers ? { status: conversationStatus(code), body: { ok: false, code }, headers } : { status: conversationStatus(code), body: { ok: false, code } };

/**
 * The route's client: null without a key; the canned partner with AI_CLIENT=fake (refused in production by config.ts);
 * otherwise the real adapter with NO SDK retry, so one turn is at most one billable API request and the hourly limit is
 * exactly that many requests. `fetch` is for tests only.
 */
export function conversationPortFor(env: AiEnv, opts: Pick<ClaudeClientOptions, "fetch"> = {}): ClaudePort | null {
  const config = readAiConfig(env);
  const apiKey = aiApiKey(env);
  if (!config.hasKey || apiKey === undefined) return null;
  if (config.client === "fake") return cannedPartnerPort();
  return createClaudeClient({ apiKey, maxRetries: 0, ...(opts.fetch ? { fetch: opts.fetch } : {}) });
}

export async function handleConversation(body: unknown, deps: ConversationDeps): Promise<ConversationResult> {
  const parsed = conversationRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };
  const { day, exerciseId, history, message } = parsed.data;
  const { db, userId, content = repoContent, clock = () => new Date() } = deps;

  const env = deps.env ?? process.env;
  const config = readAiConfig(env);
  if (!config.conversation.on) return fail("ai_not_configured");
  const port = deps.port ?? conversationPortFor(env);
  if (!port) return fail("ai_not_configured");
  const model = config.conversation.model;

  const turnIndex = learnerTurnsIn(history);
  if (turnIndex >= CONVERSATION_MAX_TURNS) return fail("conversation_over");

  // The roleplay, from the content only. A file that fails to load answers like a missing one (as POST /api/attempts).
  let lesson: Lesson | null = null;
  try {
    lesson = content.getLesson(day);
  } catch (e) {
    console.error("[ai conversation] the lesson file failed to load", { day, error: errorName(e) });
  }
  const found = lesson ? findExercise(lesson, exerciseId) : undefined;
  if (!lesson || !found) return fail("unknown_exercise");
  const ex = found.exercise;
  if (ex.type !== "roleplay") return fail("not_roleplay_exercise");
  let targetWords: string[] = [];
  try {
    targetWords = lesson.vocab.map((id) => content.getVocab(id)?.word).filter((w): w is string => typeof w === "string");
  } catch (e) {
    console.error("[ai conversation] the word bank failed to load", { error: errorName(e) });
  }
  const request = buildConversationRequest({
    model,
    scenario: ex.scenario.en,
    aiRole: ex.aiRole,
    goals: ex.goals.map((g) => g.en),
    level: lesson.cefr,
    targetWords,
    history,
    message,
  });

  const outcome = await gatedAiCall({
    db,
    userId,
    feature: "conversation",
    day,
    config,
    model,
    request,
    port,
    content,
    clock,
    interpret: (result) => interpretConversationResult(result, { learnerMessage: message, turnIndex }),
    log: { threw: "[ai conversation] the Claude port threw", failed: "ai conversation turn failed", extra: { turn: turnIndex + 1 } },
  });
  if (outcome.kind === "locked") return fail("locked_day");
  if (outcome.kind === "busy") return fail("ai_busy", { "Retry-After": String(outcome.retryAfterSeconds) });
  if (outcome.kind === "cap") return fail("ai_cap_reached");
  const { reply } = outcome;
  if (reply.ok) return { status: 200, body: reply };
  return fail(reply.code);
}
