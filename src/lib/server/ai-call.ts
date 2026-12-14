// The gated, metered Claude call shared by the AI routes (docs/plans/ai-plan.md 3.7, 3.9, 3.10): writing feedback and
// the conversation. SERVER ONLY. Everything about money and concurrency lives here once, so both routes behave the same:
//
// 1. One short transaction under the profile row lock (the lock order of lesson completion), never held during the call:
//    the day may be opened -> the rate limit (per learner: one call in flight across the features, the feature's hourly
//    count) -> with a cap set, the household lock (budget.ts lockHouseholdCap, after the profile lock) -> the household's
//    monthly cap (a cost-0 `ai_cap_reached` row, no call) -> the in-flight row at the call's MAXIMUM cost. The household
//    lock makes "check, then marker" one step across learners: a second learner's check sees the first one's marker, so
//    the month can pass the cap by at most ONE call's maximum cost (docs/plans/login-plan.md G).
//    `startedAt` is read with the lock held (a wait for the lock does not age the marker), and the call's deadline is
//    counted from that instant: the marker always outlives the call (AI_CALL_DEADLINE_MS < AI_IN_FLIGHT_STALE_MS).
// 2. The call, aborted at the deadline. A port that throws is a bug: `ai_unavailable`, its error's name logged only.
// 3. The result interpreted by the feature (validation), the row filled in. No usage but maybe billed (timeout, network,
//    a throwing port) = the maximum cost, never too little.
// 4. A failure is logged as one line of numbers (feature, model, outcome, tokens, latency + the caller's extra numbers):
//    never any learner or model text.
import { getCheckpointGate, type CheckpointContent } from "@/db/queries/checkpoints";
import { getProfile } from "@/db/queries/progress";
import { withTransactionRetry } from "@/db/queries/tx";
import type { Db } from "@/db/types";
import { checkBudget, lockHouseholdCap, monthSpendMicroUsd } from "@/lib/ai/budget";
import type { AiConfig, AiModel } from "@/lib/ai/config";
import { callRecordFor, finishCall, recordCall, startCall } from "@/lib/ai/ledger";
import type { AiErrorCode, ClaudePort, CompleteRequest, CompleteResult } from "@/lib/ai/port";
import { maxCallCostMicroUsd } from "@/lib/ai/pricing";
import { AI_CALL_DEADLINE_MS, AI_HOURLY_LIMITS, rateLimitDecision, recentCalls, type LimitedFeature } from "@/lib/ai/rate-limit";
import { isDayUnlocked } from "@/lib/attempts/unlock";

export type AiReplyError = { ok: false; code: AiErrorCode | "ai_invalid_output" };

export type GatedCallInput<R extends { ok: true }> = {
  db: Db;
  userId: string;
  feature: LimitedFeature;
  /** the lesson day of the exercise: checked against the days the learner may open, under the lock */
  day: number;
  config: Pick<AiConfig, "monthlyCapUsd">;
  model: AiModel;
  request: CompleteRequest;
  port: ClaudePort;
  content: CheckpointContent;
  clock: () => Date;
  /** the feature's validation: what the learner gets, and what the ledger records */
  interpret: (result: CompleteResult) => { reply: R | AiReplyError; ledger: CompleteResult };
  log: {
    /** the console.error line when the port throws, e.g. "[ai writing] the Claude port threw" */
    threw: string;
    /** the console.warn line of a failed call, e.g. "ai writing check failed" */
    failed: string;
    /** more numbers for the failure line (never text) */
    extra?: Record<string, number>;
  };
};

export type GatedCallResult<R> =
  | { kind: "locked" }
  | { kind: "busy"; retryAfterSeconds: number }
  | { kind: "cap" }
  | { kind: "done"; reply: R | AiReplyError };

/** Failures without usage that may still have been billed (the request may have reached the API): priced at the maximum. */
const MAYBE_BILLED = new Set(["ai_timeout", "ai_unavailable"]);

export const errorName = (e: unknown) => (e instanceof Error ? e.name : "unknown");

export async function gatedAiCall<R extends { ok: true }>(input: GatedCallInput<R>): Promise<GatedCallResult<R>> {
  const { db, userId, feature, day, config, model, request, port, content, clock, interpret, log } = input;
  // what the in-flight row holds until the call is finished, and what a no-usage timeout records (pessimistic on purpose)
  const maxCost = maxCallCostMicroUsd(request);

  type Gate = { kind: "locked" } | { kind: "busy"; retryAfterSeconds: number } | { kind: "cap" } | { kind: "go"; id: string; startedAt: Date };
  const gate = await withTransactionRetry(db, async (tx): Promise<Gate> => {
    const profile = await getProfile(tx, userId, { lock: "update" });
    const startedAt = clock();
    const { playableDay } = await getCheckpointGate(tx, userId, profile, content);
    if (!isDayUnlocked(day, playableDay)) return { kind: "locked" };
    const rate = rateLimitDecision(await recentCalls(tx, userId, feature, startedAt), startedAt, { feature, perHour: AI_HOURLY_LIMITS[feature] });
    if (!rate.ok) return { kind: "busy", retryAfterSeconds: rate.retryAfterSeconds };
    if (config.monthlyCapUsd !== null) {
      await lockHouseholdCap(tx);
      if (checkBudget(config, await monthSpendMicroUsd(tx, startedAt)) === "cap_reached") {
        await recordCall(tx, callRecordFor({ kind: "error", code: "ai_cap_reached" }, { userId, feature, request, now: startedAt }));
        return { kind: "cap" };
      }
    }
    return { kind: "go", id: await startCall(tx, { userId, feature, model, createdAt: startedAt, costMicroUsd: maxCost }), startedAt };
  });
  if (gate.kind !== "go") return gate;

  const started = clock();
  const abort = new AbortController();
  const deadline = setTimeout(() => abort.abort(), Math.max(0, gate.startedAt.getTime() + AI_CALL_DEADLINE_MS - started.getTime()));
  let result: CompleteResult;
  try {
    result = await port.complete({ ...request, signal: abort.signal });
  } catch (e) {
    // a bug, not an API failure: the learner gets a normal error, the log gets the error's name only
    console.error(log.threw, { error: errorName(e) });
    result = { kind: "error", code: "ai_unavailable" };
  } finally {
    clearTimeout(deadline);
  }
  const finished = clock();
  const { reply, ledger } = interpret(result);
  const record = callRecordFor(ledger, { userId, feature, request, now: gate.startedAt });
  // no usage but maybe billed (timeout, network, a throwing port): record the maximum, never too little (plan 3.9)
  if (ledger.kind === "error" && !ledger.usage && MAYBE_BILLED.has(ledger.code)) record.costMicroUsd = maxCost;
  await finishCall(db, gate.id, record, finished);

  if (!reply.ok) {
    console.warn(log.failed, {
      feature,
      model: record.model,
      outcome: reply.code,
      ...log.extra,
      inputTokens: record.usage.input,
      outputTokens: record.usage.output,
      latencyMs: finished.getTime() - started.getTime(),
    });
  }
  return { kind: "done", reply };
}
