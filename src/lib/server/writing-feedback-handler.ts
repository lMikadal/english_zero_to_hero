// POST /api/ai/writing-feedback (docs/plans/ai-plan.md 3.4, 3.6, 3.7, 3.8): Claude's advice on one sentence the learner
// wrote in a free_write or use_in_sentence exercise. ADVICE ONLY (plan D2): the only table it writes is ai_calls, never
// attempts, progress, SRS, weak points, the profile or rewards. Never through the offline queue (plan 1 item 4).
//
// Order: body (strict: the client names the exercise, nothing else) -> feature on (else ai_not_configured, no database)
// -> the exercise from content/ (prompt, CEFR level, target word) -> one short transaction under the profile row lock:
// the day may be opened, the rate limit, the monthly cap, then the in-flight row -> the call (no lock held, aborted at
// AI_CALL_DEADLINE_MS) -> validation of the answer -> the row filled in -> the answer.
//
// Privacy: the learner's text goes to the API only. It is not stored (ai_calls holds numbers), not logged (failures log
// feature, model, outcome, tokens and latency) and the response is no-store (runJsonRoute).
import { createClaudeClient, type ClaudeClientOptions } from "@/lib/ai/client";
import { aiApiKey, readAiConfig, type AiEnv } from "@/lib/ai/config";
import type { ClaudePort } from "@/lib/ai/port";
import { echoWritingPort } from "@/lib/ai/writing/dev-fake";
import { interpretWritingResult } from "@/lib/ai/writing/outcome";
import { buildWritingRequest } from "@/lib/ai/writing/prompt";
import { findExercise } from "@/lib/attempts/derive";
import type { Checkpoint } from "@/lib/content/checkpoint-schema";
import { getCheckpoint, getLesson, getVocabEntry } from "@/lib/content/repo";
import type { Lesson, VocabItem } from "@/lib/content/schema";
import { writingFeedbackRequestSchema, writingFeedbackStatus, type WritingFeedbackErrorCode, type WritingFeedbackResponse } from "@/lib/writing-feedback/contract";
import { errorName, gatedAiCall } from "./ai-call";
import type { HandlerDeps } from "./attempts-handler";

/** Where the exercise comes from; a test seam (default: the content files). */
export type WritingFeedbackContent = {
  getLesson(day: number): Lesson | null;
  getCheckpoint(afterDay: number): Checkpoint | null;
  getVocab(id: string): VocabItem | null;
};
const repoContent: WritingFeedbackContent = { getLesson: (d) => getLesson(d), getCheckpoint: (d) => getCheckpoint(d), getVocab: (id) => getVocabEntry(id) };

export type WritingFeedbackDeps = HandlerDeps & {
  /** default process.env */
  env?: AiEnv;
  /** default: the real client, or the canned echo checker with AI_CLIENT=fake (never in production) */
  port?: ClaudePort;
  content?: WritingFeedbackContent;
  /** the wall clock (default: Date): read once the profile lock is held (the marker's time, the rate limit, the month and
   *  the call's deadline), then before and after the call; `now` (the request time) is not used for those */
  clock?: () => Date;
};

export type WritingFeedbackResult =
  | { status: number; body: WritingFeedbackResponse; headers?: Record<string, string> }
  | { status: 400; body: { error: "invalid_body" } };

const fail = (code: WritingFeedbackErrorCode, headers?: Record<string, string>): WritingFeedbackResult =>
  headers ? { status: writingFeedbackStatus(code), body: { ok: false, code }, headers } : { status: writingFeedbackStatus(code), body: { ok: false, code } };

/**
 * The route's client: null without a key; the canned echo checker with AI_CLIENT=fake (refused in production by
 * config.ts); otherwise the real adapter with NO SDK retry, so one request is at most one billable API request and the
 * hourly limit of 20 is exactly 20 requests (other options are the app defaults). `fetch` is for tests only.
 */
export function writingPortFor(env: AiEnv, opts: Pick<ClaudeClientOptions, "fetch"> = {}): ClaudePort | null {
  const config = readAiConfig(env);
  const apiKey = aiApiKey(env);
  if (!config.hasKey || apiKey === undefined) return null;
  if (config.client === "fake") return echoWritingPort();
  return createClaudeClient({ apiKey, maxRetries: 0, ...(opts.fetch ? { fetch: opts.fetch } : {}) });
}

export async function handleWritingFeedback(body: unknown, deps: WritingFeedbackDeps): Promise<WritingFeedbackResult> {
  const parsed = writingFeedbackRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };
  const { day, exerciseId, text } = parsed.data;
  const { db, userId, content = repoContent, clock = () => new Date() } = deps;

  const env = deps.env ?? process.env;
  const config = readAiConfig(env);
  if (!config.writing.on) return fail("ai_not_configured");
  const port = deps.port ?? writingPortFor(env);
  if (!port) return fail("ai_not_configured");
  const model = config.writing.model;

  // The exercise, from the content only. A file that fails to load answers like a missing one (as POST /api/attempts).
  let lesson: Lesson | null = null;
  try {
    lesson = content.getLesson(day);
  } catch (e) {
    console.error("[ai writing] the lesson file failed to load", { day, error: errorName(e) });
  }
  const found = lesson ? findExercise(lesson, exerciseId) : undefined;
  if (!lesson || !found) return fail("unknown_exercise");
  const ex = found.exercise;
  if (ex.type !== "free_write" && ex.type !== "use_in_sentence") return fail("not_writing_exercise");
  let targetWords: string[] = [];
  if (ex.type === "use_in_sentence") {
    try {
      const word = content.getVocab(ex.vocabId)?.word;
      targetWords = word ? [word] : [];
    } catch (e) {
      console.error("[ai writing] the word bank failed to load", { error: errorName(e) });
    }
  }
  const request = buildWritingRequest({ model, prompt: ex.prompt, learnerText: text, level: lesson.cefr, targetWords });
  // the lock, the gates, the in-flight row, the call, the ledger and the failure log (src/lib/server/ai-call.ts)
  const outcome = await gatedAiCall({
    db,
    userId,
    feature: "writing",
    day,
    config,
    model,
    request,
    port,
    content,
    clock,
    interpret: (result) => interpretWritingResult(result, text),
    log: { threw: "[ai writing] the Claude port threw", failed: "ai writing check failed" },
  });
  if (outcome.kind === "locked") return fail("locked_day");
  if (outcome.kind === "busy") return fail("ai_busy", { "Retry-After": String(outcome.retryAfterSeconds) });
  if (outcome.kind === "cap") return fail("ai_cap_reached");
  const { reply } = outcome;
  if (reply.ok) return { status: 200, body: reply };
  return fail(reply.code);
}
