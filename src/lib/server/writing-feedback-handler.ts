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
import { getCheckpointGate } from "@/db/queries/checkpoints";
import { getProfile } from "@/db/queries/progress";
import { withTransactionRetry } from "@/db/queries/tx";
import { checkBudget, monthSpendMicroUsd } from "@/lib/ai/budget";
import { createClaudeClient, type ClaudeClientOptions } from "@/lib/ai/client";
import { aiApiKey, readAiConfig, type AiEnv } from "@/lib/ai/config";
import { callRecordFor, finishCall, recordCall, startCall } from "@/lib/ai/ledger";
import type { ClaudePort, CompleteResult } from "@/lib/ai/port";
import { maxCallCostMicroUsd } from "@/lib/ai/pricing";
import { AI_CALL_DEADLINE_MS, rateLimitDecision, recentCalls } from "@/lib/ai/rate-limit";
import { echoWritingPort } from "@/lib/ai/writing/dev-fake";
import { interpretWritingResult } from "@/lib/ai/writing/outcome";
import { buildWritingRequest } from "@/lib/ai/writing/prompt";
import { findExercise } from "@/lib/attempts/derive";
import { isDayUnlocked } from "@/lib/attempts/unlock";
import type { Checkpoint } from "@/lib/content/checkpoint-schema";
import { getCheckpoint, getLesson, getVocabEntry } from "@/lib/content/repo";
import type { Lesson, VocabItem } from "@/lib/content/schema";
import { writingFeedbackRequestSchema, writingFeedbackStatus, type WritingFeedbackErrorCode, type WritingFeedbackResponse } from "@/lib/writing-feedback/contract";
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

/** Failures without usage that may still have been billed (the request may have reached the API): priced at the maximum. */
const MAYBE_BILLED = new Set(["ai_timeout", "ai_unavailable"]);

const errorName = (e: unknown) => (e instanceof Error ? e.name : "unknown");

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
  // what the in-flight row holds until the call is finished, and what a no-usage timeout records (pessimistic on purpose)
  const maxCost = maxCallCostMicroUsd(request);

  // Short check-and-insert under the profile row lock (the lock order of lesson completion); never held during the call.
  // `startedAt` is read with the lock held (a wait for the lock does not age the marker), and the call's deadline is
  // counted from that same instant: the marker always outlives the call (AI_CALL_DEADLINE_MS < AI_IN_FLIGHT_STALE_MS).
  type Gate = { kind: "locked" } | { kind: "busy"; retryAfterSeconds: number } | { kind: "cap" } | { kind: "go"; id: string; startedAt: Date };
  const gate = await withTransactionRetry(db, async (tx): Promise<Gate> => {
    const profile = await getProfile(tx, userId, { lock: "update" });
    const startedAt = clock();
    const { playableDay } = await getCheckpointGate(tx, userId, profile, content);
    if (!isDayUnlocked(day, playableDay)) return { kind: "locked" };
    const rate = rateLimitDecision(await recentCalls(tx, userId, "writing", startedAt), startedAt);
    if (!rate.ok) return { kind: "busy", retryAfterSeconds: rate.retryAfterSeconds };
    if (config.monthlyCapUsd !== null && checkBudget(config, await monthSpendMicroUsd(tx, userId, startedAt)) === "cap_reached") {
      await recordCall(tx, callRecordFor({ kind: "error", code: "ai_cap_reached" }, { userId, feature: "writing", request, now: startedAt }));
      return { kind: "cap" };
    }
    return { kind: "go", id: await startCall(tx, { userId, feature: "writing", model, createdAt: startedAt, costMicroUsd: maxCost }), startedAt };
  });
  if (gate.kind === "locked") return fail("locked_day");
  if (gate.kind === "busy") return fail("ai_busy", { "Retry-After": String(gate.retryAfterSeconds) });
  if (gate.kind === "cap") return fail("ai_cap_reached");

  const started = clock();
  const abort = new AbortController();
  const deadline = setTimeout(() => abort.abort(), Math.max(0, gate.startedAt.getTime() + AI_CALL_DEADLINE_MS - started.getTime()));
  let result: CompleteResult;
  try {
    result = await port.complete({ ...request, signal: abort.signal });
  } catch (e) {
    // a bug, not an API failure: the learner gets a normal error, the log gets the error's name only
    console.error("[ai writing] the Claude port threw", { error: errorName(e) });
    result = { kind: "error", code: "ai_unavailable" };
  } finally {
    clearTimeout(deadline);
  }
  const finished = clock();
  const { reply, ledger } = interpretWritingResult(result, text);
  const record = callRecordFor(ledger, { userId, feature: "writing", request, now: gate.startedAt });
  // no usage but maybe billed (timeout, network, a throwing port): record the maximum, never too little (plan 3.9)
  if (ledger.kind === "error" && !ledger.usage && MAYBE_BILLED.has(ledger.code)) record.costMicroUsd = maxCost;
  await finishCall(db, gate.id, record, finished);

  if (reply.ok) return { status: 200, body: reply };
  console.warn("ai writing check failed", {
    feature: "writing",
    model: record.model,
    outcome: reply.code,
    inputTokens: record.usage.input,
    outputTokens: record.usage.output,
    latencyMs: finished.getTime() - started.getTime(),
  });
  return fail(reply.code);
}
