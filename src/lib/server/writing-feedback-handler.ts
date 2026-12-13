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
import { getClaudePort } from "@/lib/ai/client";
import { readAiConfig, type AiConfig, type AiEnv } from "@/lib/ai/config";
import { callRecordFor, finishCall, recordCall, startCall } from "@/lib/ai/ledger";
import type { ClaudePort, CompleteResult } from "@/lib/ai/port";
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
  /** the wall clock for the finish time and latency (default: Date); `now` is the start */
  clock?: () => Date;
};

export type WritingFeedbackResult =
  | { status: number; body: WritingFeedbackResponse; headers?: Record<string, string> }
  | { status: 400; body: { error: "invalid_body" } };

const fail = (code: WritingFeedbackErrorCode, headers?: Record<string, string>): WritingFeedbackResult =>
  headers ? { status: writingFeedbackStatus(code), body: { ok: false, code }, headers } : { status: writingFeedbackStatus(code), body: { ok: false, code } };

function defaultPort(env: AiEnv, config: AiConfig): ClaudePort | null {
  return config.client === "fake" ? echoWritingPort() : getClaudePort(env);
}

const errorName = (e: unknown) => (e instanceof Error ? e.name : "unknown");

export async function handleWritingFeedback(body: unknown, deps: WritingFeedbackDeps): Promise<WritingFeedbackResult> {
  const parsed = writingFeedbackRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };
  const { day, exerciseId, text } = parsed.data;
  const { db, userId, now, content = repoContent, clock = () => new Date() } = deps;

  const env = deps.env ?? process.env;
  const config = readAiConfig(env);
  if (!config.writing.on) return fail("ai_not_configured");
  const port = deps.port ?? defaultPort(env, config);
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

  // Short check-and-insert under the profile row lock (the lock order of lesson completion); never held during the call.
  type Gate = { kind: "locked" } | { kind: "busy"; retryAfterSeconds: number } | { kind: "cap" } | { kind: "go"; id: string };
  const gate = await withTransactionRetry(db, async (tx): Promise<Gate> => {
    const profile = await getProfile(tx, userId, { lock: "update" });
    const { playableDay } = await getCheckpointGate(tx, userId, profile, content);
    if (!isDayUnlocked(day, playableDay)) return { kind: "locked" };
    const rate = rateLimitDecision(await recentCalls(tx, userId, "writing", now), now);
    if (!rate.ok) return { kind: "busy", retryAfterSeconds: rate.retryAfterSeconds };
    if (config.monthlyCapUsd !== null && checkBudget(config, await monthSpendMicroUsd(tx, userId, now)) === "cap_reached") {
      await recordCall(tx, callRecordFor({ kind: "error", code: "ai_cap_reached" }, { userId, feature: "writing", request, now }));
      return { kind: "cap" };
    }
    return { kind: "go", id: await startCall(tx, { userId, feature: "writing", model, createdAt: now }) };
  });
  if (gate.kind === "locked") return fail("locked_day");
  if (gate.kind === "busy") return fail("ai_busy", { "Retry-After": String(gate.retryAfterSeconds) });
  if (gate.kind === "cap") return fail("ai_cap_reached");

  const started = clock();
  let result: CompleteResult;
  try {
    result = await port.complete({ ...request, signal: AbortSignal.timeout(AI_CALL_DEADLINE_MS) });
  } catch (e) {
    // a bug, not an API failure: the learner gets a normal error, the log gets the error's name only
    console.error("[ai writing] the Claude port threw", { error: errorName(e) });
    result = { kind: "error", code: "ai_unavailable" };
  }
  const finished = clock();
  const { reply, ledger } = interpretWritingResult(result, text);
  const record = callRecordFor(ledger, { userId, feature: "writing", request, now });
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
