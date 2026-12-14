// The usage ledger (docs/plans/ai-plan.md 3.7). SERVER ONLY (writes the database). Every Claude call of a feature goes
// through meteredComplete: budget check, the call, one ai_calls row whatever the outcome. Rows hold counts, cost and
// outcome only: never the request text or the answer.
//
// Concurrency guarantee of meteredComplete (with AI_MONTHLY_CAP_USD set): a call is refused when the household's spend
// RECORDED this month (budget.ts) is at or above the cap when its check runs. Calls still in flight are not counted, so
// calls that start together can all pass and overshoot the cap by at most their own cost (each bounded by its maxTokens).
// No lock is held during the call (it can take 20 s). The feature routes do not use it: they go through
// src/lib/server/ai-call.ts, which writes an in-flight marker at the call's maximum cost under a household-wide lock, so
// there the month passes the cap by at most one call's maximum cost, whichever learners call at once.
//
// Failures: an error that carries usage (truncated, refused, bad JSON: a message came back) is priced like an answer;
// one without (HTTP error, network, timeout, cap) is recorded at cost 0.
//
// Ledger write failure: the learner still gets the model's answer (or the port's error): the money is already spent and
// hiding the answer would only make them pay again. The failure goes to the server log as one line with feature, model,
// outcome, cost and the database error code, never any request or answer text. The month sum then misses that call.
import { eq } from "drizzle-orm";
import type { DbOrTx } from "@/db/types";
import { aiCalls, type AiCallOutcome, type AiFeature } from "@/db/schema";
import { checkBudget, monthSpendMicroUsd } from "./budget";
import type { AiConfig } from "./config";
import type { AiUsage, ClaudePort, CompleteRequest, CompleteResult } from "./port";
import { costMicroUsd } from "./pricing";

export type CallRecord = {
  userId: string;
  feature: AiFeature;
  /** the model that answered (reported with ok and billed errors), else the one asked for */
  model: string;
  usage: AiUsage;
  costMicroUsd: number;
  outcome: AiCallOutcome;
  createdAt: Date;
};

const count = (n: number) => (Number.isFinite(n) && n > 0 ? Math.ceil(n) : 0);

export async function recordCall(db: DbOrTx, r: CallRecord): Promise<void> {
  await db.insert(aiCalls).values({
    userId: r.userId,
    feature: r.feature,
    model: r.model,
    inputTokens: count(r.usage.input),
    outputTokens: count(r.usage.output),
    cacheReadTokens: count(r.usage.cacheRead),
    cacheWriteTokens: count(r.usage.cacheWrite),
    costMicroUsd: r.costMicroUsd,
    outcome: r.outcome,
    createdAt: r.createdAt,
    finishedAt: r.createdAt,
  });
}

/**
 * The in-flight marker of a feature route (src/lib/ai/rate-limit.ts): a row inserted BEFORE the call, unfinished
 * (finished_at NULL), outcome `ai_unavailable` and the call's MAXIMUM possible cost (pricing.ts maxCallCostMicroUsd), so
 * a call that never comes back (a crash, a failed final update) over-counts the month on purpose instead of hiding money
 * that may have been spent. finishCall fills in the real values. Returns the row id.
 */
export async function startCall(db: DbOrTx, s: { userId: string; feature: AiFeature; model: string; createdAt: Date; costMicroUsd: number }): Promise<string> {
  const [row] = await db
    .insert(aiCalls)
    .values({ userId: s.userId, feature: s.feature, model: s.model, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costMicroUsd: s.costMicroUsd, outcome: "ai_unavailable", createdAt: s.createdAt, finishedAt: null })
    .returning({ id: aiCalls.id });
  return row.id;
}

/**
 * Fills in the row of startCall with what happened (its created_at stays the start). A failure is logged like a ledger
 * write failure (no text) and swallowed: the learner still gets the answer; the row then stays a marker at the maximum cost that stops
 * blocking after AI_IN_FLIGHT_STALE_MS.
 */
export async function finishCall(db: DbOrTx, id: string, r: CallRecord, finishedAt: Date): Promise<void> {
  try {
    await db
      .update(aiCalls)
      .set({
        model: r.model,
        inputTokens: count(r.usage.input),
        outputTokens: count(r.usage.output),
        cacheReadTokens: count(r.usage.cacheRead),
        cacheWriteTokens: count(r.usage.cacheWrite),
        costMicroUsd: r.costMicroUsd,
        outcome: r.outcome,
        finishedAt,
      })
      .where(eq(aiCalls.id, id));
  } catch (e) {
    logWriteFailure(r, e);
  }
}

const NO_USAGE: AiUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** The ledger row of a port result: priced from the usage a billed result reports, cost 0 without one. */
export function callRecordFor(result: CompleteResult, base: { userId: string; feature: AiFeature; request: Pick<CompleteRequest, "model">; now: Date }): CallRecord {
  const common = { userId: base.userId, feature: base.feature, createdAt: base.now };
  if (result.kind === "ok") {
    const model = result.model || base.request.model; // the table refuses an empty model; never lose a billed row over it
    return { ...common, model, usage: result.usage, costMicroUsd: costMicroUsd(model, result.usage), outcome: "ok" };
  }
  // a failure that came with a message carries what the API billed; without it (no message came back) cost 0
  const model = result.model || base.request.model;
  const usage = result.usage ?? NO_USAGE;
  return { ...common, model, usage, costMicroUsd: result.usage ? costMicroUsd(model, usage) : 0, outcome: result.code };
}

/** Writes the row; a failure is logged (no text) and swallowed so it never hides the result from the learner. */
async function recordQuietly(db: DbOrTx, row: CallRecord): Promise<void> {
  try {
    await recordCall(db, row);
  } catch (e) {
    logWriteFailure(row, e);
  }
}

function logWriteFailure(row: CallRecord, e: unknown): void {
  const err = e as { code?: string; cause?: { code?: string }; name?: string };
  console.error("ai ledger write failed", {
    feature: row.feature,
    model: row.model,
    outcome: row.outcome,
    costMicroUsd: row.costMicroUsd,
    error: err.cause?.code ?? err.code ?? err.name ?? "unknown",
  });
}

export type MeteredInput = {
  userId: string;
  feature: AiFeature;
  config: Pick<AiConfig, "monthlyCapUsd">;
  request: CompleteRequest;
  now: Date;
};

/**
 * Budget check (only when a cap is set), then the call, then the ledger row. Returns the port's result unchanged, or
 * `ai_cap_reached` without calling the port. A port that throws (a bug, not an API failure) is recorded as
 * `ai_unavailable` at cost 0 and the error is rethrown.
 */
export async function meteredComplete(db: DbOrTx, port: ClaudePort, input: MeteredInput): Promise<CompleteResult> {
  const { userId, feature, config, request, now } = input;
  if (config.monthlyCapUsd !== null && checkBudget(config, await monthSpendMicroUsd(db, now)) === "cap_reached") {
    const refused: CompleteResult = { kind: "error", code: "ai_cap_reached" };
    await recordQuietly(db, callRecordFor(refused, { userId, feature, request, now }));
    return refused;
  }
  let result: CompleteResult;
  try {
    result = await port.complete(request);
  } catch (e) {
    await recordQuietly(db, callRecordFor({ kind: "error", code: "ai_unavailable" }, { userId, feature, request, now }));
    throw e;
  }
  await recordQuietly(db, callRecordFor(result, { userId, feature, request, now }));
  return result;
}
