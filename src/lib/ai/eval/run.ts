// The paid eval run (`make ai-eval CONFIRM=spend MODELS=...`, docs/AI_EVAL.md). SERVER ONLY. Everything is injected
// (environment, port, clock, files, ledger) so the whole run is tested with FakeClaudePort (run.test.ts).
// Safety, in order:
// 1. Refuses unless CONFIRM=spend, not under vitest or CI, a key is configured, the client is not the fake, and the
//    MODELS / JUDGE / JUDGE_MODEL / CONCURRENCY / MAX_CALLS settings are valid. Nothing is called or written before.
// 2. Prints the same estimate as `make ai-eval-estimate` for exactly this run. That estimate is the spend cap: a call
//    starts only when the cost reported so far (earlier runs of these files included) + the maximum of the calls in
//    flight + its own maximum stays within it. The hard cap on calls is the number the estimate planned (MAX_CALLS can
//    only lower it).
//    A call that ends with no usage but may have been billed (ai_timeout, network: ai_unavailable) is charged to the cap
//    at its full maximum and marked in the result (unbilledChargeMicroUsd); an item with two such calls is final.
//    The server-side fallback's refused first round is billed but not in the usage (pricing.ts header): the estimate
//    says so, the cap cannot see it.
// 3. Stops at once on ai_billing or ai_not_configured, and after 3 unbilled errors in a row (the item and the judge
//    pools alike); the reason goes to the console and the result file.
// 4. One run at a time: a lock file in the results folder (created exclusively, removed at the end).
// 5. Bounded concurrency (CONCURRENCY, default 2, at most 4). Requests go through the port only.
// 6. Every call is recorded with feature `eval` when a ledger is given (optional); a ledger failure is logged once and
//    never stops the run.
// 7. After every call the result file is written (atomic), so a stopped or crashed run is continued, not paid again.
import fs from "node:fs";
import path from "node:path";
import { readAiConfig, type AiModel } from "../config";
import type { AiErrorCode, AiUsage, ClaudePort, CompleteRequest } from "../port";
import { costMicroUsd } from "../pricing";
import { WRITING_EFFORT, WRITING_MAX_TOKENS } from "../writing/prompt";
import type { EvalItem } from "./dataset";
import { maxCallCostMicroUsd, estimateRun, formatEstimate, parseModels, writingRequestFor } from "./estimate";
import { JUDGE_SEED, JUDGE_TRIES, THAI_SAMPLE_SIZE, buildJudgeRequest, judgeScoresSchema, sampleExplanations, samplePasses, type JudgeResult } from "./judge";
import { renderEvalDoc } from "./report";
import { acquireLock, promptHash, readResultFiles, resultFileName, writeResultFile, type ResultFile } from "./results";
import type { ItemRun } from "./score";

export type EvalCallRecord = { feature: "eval"; model: string; usage: AiUsage; costMicroUsd: number; outcome: "ok" | AiErrorCode };

export type RunDeps = {
  env: Readonly<Record<string, string | undefined>>;
  /** null when no key reached the client */
  port: ClaudePort | null;
  items: EvalItem[];
  datasetHash: string;
  resultsDir: string;
  /** docs/AI_EVAL.md, regenerated at the end */
  docPath?: string;
  now: () => Date;
  /** milliseconds, for latency */
  clock?: () => number;
  record?: (call: EvalCallRecord) => Promise<void>;
  log?: (line: string) => void;
  /** written into the lock file; default "pid <pid> at <time>" */
  lockOwner?: string;
};

export type StopReason = "spend_cap" | "call_cap" | "billing" | "not_configured" | "repeated_errors";

export type RunOutcome =
  | { status: "refused"; reason: string }
  | { status: "done" | "stopped"; stopReason?: StopReason; spentMicroUsd: number; capMicroUsd: number; calls: number; files: string[] };

/** Unbilled errors in a row (no usage) that stop the run: a dead network or an overloaded API only burns time and retries. */
export const MAX_ERRORS_IN_A_ROW = 3;
/** Calls of one item that ended with no usage (timeout, network) after which the item is final. */
export const MAX_TIMEOUTS = 2;

const STOP_TEXT: Record<StopReason, string> = {
  spend_cap: "the next call could pass the printed estimate",
  call_cap: "the cap on calls was reached",
  billing: "the API refused for billing (credit or spend limit): nothing more was sent",
  not_configured: "the API refused the key: nothing more was sent",
  repeated_errors: `${MAX_ERRORS_IN_A_ROW} errors in a row with no answer (busy, timeout or network)`,
};
/** May have been billed though no usage came back: charged to the cap at the call's maximum. */
const UNCERTAIN = new Set<string>(["ai_timeout", "ai_unavailable"]);

type Options = { models: AiModel[]; judgeModel: AiModel | null; concurrency: number; maxCalls: number | null };

const NO_USAGE: AiUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/**
 * A real CI runner, not just CI=true: the app image sets CI=true at build time so pnpm never prompts (Dockerfile), which
 * made every `make ai-eval` refuse. GitHub Actions (the only CI of this repo) always sets GITHUB_ACTIONS=true.
 */
export function underCiRunner(env: Record<string, string | undefined>): boolean {
  return env.GITHUB_ACTIONS === "true";
}

function readOptions(env: RunDeps["env"], port: ClaudePort | null): { ok: true; options: Options } | { ok: false; reason: string } {
  if (env.CONFIRM !== "spend") return { ok: false, reason: "this run spends money on the owner's Claude account: set CONFIRM=spend after the owner approved the estimate (make ai-eval-estimate)" };
  if (env.VITEST || underCiRunner(env)) return { ok: false, reason: "refused under vitest or CI: the paid run is only started by hand" };
  const config = readAiConfig(env);
  if (!config.hasKey) return { ok: false, reason: "no API key configured (ANTHROPIC_API_KEY in .env, set by the owner)" };
  const clientName = (env.AI_CLIENT ?? "").trim();
  if (config.client === "fake" || (clientName !== "" && clientName !== "real"))
    return { ok: false, reason: "AI_CLIENT is not the real client: an eval of the fake measures nothing" };
  if (port === null) return { ok: false, reason: "no Claude client (no key reached it)" };
  const models = parseModels(env.MODELS, "MODELS");
  if (!models.ok) return models;
  let judgeModel: AiModel | null = null;
  if (env.JUDGE === "1") {
    if (!env.JUDGE_MODEL?.trim()) return { ok: false, reason: "JUDGE=1 needs JUDGE_MODEL (there is no default judge)" };
    const j = parseModels(env.JUDGE_MODEL, "JUDGE_MODEL");
    if (!j.ok) return j;
    if (j.models.length !== 1) return { ok: false, reason: "JUDGE_MODEL must be exactly one model" };
    judgeModel = j.models[0];
  } else if ((env.JUDGE ?? "").trim() !== "" && env.JUDGE !== "0") return { ok: false, reason: "JUDGE must be 1 (judge the Thai sample) or empty" };
  const concurrencyText = (env.CONCURRENCY ?? "").trim() || "2";
  const concurrency = Number(concurrencyText);
  if (!/^[1-4]$/.test(concurrencyText)) return { ok: false, reason: "CONCURRENCY must be 1 to 4" };
  const maxText = (env.MAX_CALLS ?? "").trim();
  if (maxText !== "" && !/^[1-9][0-9]*$/.test(maxText)) return { ok: false, reason: "MAX_CALLS must be a whole number above 0" };
  return { ok: true, options: { models: models.models, judgeModel, concurrency, maxCalls: maxText ? Number(maxText) : null } };
}

const today = (d: Date) => d.toISOString().slice(0, 10);
/** The day, or day-2, day-3 ... when a file of that day exists for another dataset or prompt (never overwrite paid results). */
function freeDate(dir: string, day: string, model: string): string {
  let date = day;
  for (let n = 2; fs.existsSync(path.join(dir, resultFileName(date, model))); n++) date = `${day}-${n}`;
  return date;
}
/** A run with a final answer: ok, a failure the API billed, or two calls that timed out. Other errors are retried by the next run. */
const isFinal = (r: ItemRun) => r.outcome === "ok" || r.usage !== undefined || (r.timeouts ?? 0) >= MAX_TIMEOUTS;
const charged = (r: { costMicroUsd: number; unbilledChargeMicroUsd?: number }) => r.costMicroUsd + (r.unbilledChargeMicroUsd ?? 0);
const fileCost = (f: ResultFile) =>
  Object.values(f.runs).reduce((n, r) => n + charged(r), 0) + (f.judge?.results ?? []).reduce((n, r) => n + charged(r), 0) + (f.judgePriorSpendMicroUsd ?? 0);

/** Runs `tasks` with at most `limit` at once; a task returning false stops new ones from starting. */
async function pool<T>(tasks: T[], limit: number, run: (t: T) => Promise<boolean>): Promise<void> {
  let next = 0;
  let stop = false;
  const worker = async () => {
    while (!stop && next < tasks.length) {
      const t = tasks[next++];
      if (!(await run(t))) stop = true;
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
}

export async function runEval(deps: RunDeps): Promise<RunOutcome> {
  const checked = readOptions(deps.env, deps.port);
  if (!checked.ok) return { status: "refused", reason: checked.reason };
  const lock = acquireLock(deps.resultsDir, deps.lockOwner ?? `pid ${process.pid} at ${deps.now().toISOString()}`);
  if (!lock.ok)
    return {
      status: "refused",
      reason: `another run holds ${lock.path} (${lock.holder || "unknown"}). If no run is going on (it crashed or was killed), the lock is stale: delete ${lock.path} and run again`,
    };
  try {
    return await runLocked(deps, checked.options);
  } finally {
    lock.release();
  }
}

async function runLocked(deps: RunDeps, { models, judgeModel, concurrency, maxCalls }: Options): Promise<RunOutcome> {
  const port = deps.port!;
  const log = deps.log ?? (() => {});
  const clock = deps.clock ?? (() => performance.now());
  const hash = promptHash();

  const estimate = estimateRun({ items: deps.items, models, judgeModel, includeJudge: judgeModel !== null });
  log(formatEstimate(estimate));
  const cap = estimate.totalMaxCostMicroUsd;
  const callCap = Math.min(estimate.totalCalls, maxCalls ?? Infinity);

  const existing = readResultFiles(deps.resultsDir);
  const mine = (model: AiModel) => existing.filter((f) => f.model === model && f.datasetHash === deps.datasetHash && f.promptHash === hash).at(-1);
  let spent = models.reduce((n, m) => n + (mine(m) ? fileCost(mine(m)!) : 0), 0);
  let reserved = 0;
  let calls = 0;
  let errorsInARow = 0;
  let stopReason: StopReason | undefined;
  let ledgerWarned = false;
  const files: string[] = [];

  /** May a call with this maximum cost start now? Sets stopReason when not. */
  const gate = (maxCost: number): boolean => {
    if (stopReason) return false;
    if (calls >= callCap) stopReason = "call_cap";
    else if (spent + reserved + maxCost > cap) stopReason = "spend_cap";
    return stopReason === undefined;
  };
  // priced at the highest known rate when a fallback model could answer (the same price as the estimate)
  const maxCostOf = maxCallCostMicroUsd;

  type Called = { result: Awaited<ReturnType<ClaudePort["complete"]>>; latencyMs: number; cost: number; unbilledCharge: number; uncertain: boolean };
  async function call(request: CompleteRequest): Promise<Called> {
    const maxCost = maxCostOf(request);
    calls++;
    reserved += maxCost;
    const started = clock();
    let result: Awaited<ReturnType<ClaudePort["complete"]>>;
    try {
      result = await port.complete(request);
    } catch {
      result = { kind: "error", code: "ai_unavailable" };
    }
    const latencyMs = Math.round(clock() - started);
    reserved -= maxCost;
    const usage = result.usage;
    const servedModel = result.model || request.model;
    const cost = usage ? costMicroUsd(servedModel, usage) : 0;
    // no usage but maybe billed (timeout, network): charged to the cap at the maximum, never at 0
    const uncertain = result.kind === "error" && !usage && UNCERTAIN.has(result.code);
    const unbilledCharge = uncertain ? maxCost : 0;
    spent += cost + unbilledCharge;

    if (result.kind === "error" && result.code === "ai_billing") stopReason ??= "billing";
    else if (result.kind === "error" && result.code === "ai_not_configured") stopReason ??= "not_configured";
    else if (usage) errorsInARow = 0;
    else if (++errorsInARow >= MAX_ERRORS_IN_A_ROW) stopReason ??= "repeated_errors";

    if (deps.record) {
      try {
        await deps.record({ feature: "eval", model: servedModel, usage: usage ?? NO_USAGE, costMicroUsd: cost, outcome: result.kind === "ok" ? "ok" : result.code });
      } catch {
        if (!ledgerWarned) log("ai ledger write failed (eval): the run goes on; these calls are missing from ai_calls");
        ledgerWarned = true;
      }
    }
    return { result, latencyMs, cost, unbilledCharge, uncertain };
  }

  for (const model of models) {
    if (stopReason) break;
    const file: ResultFile = mine(model) ?? {
      format: 1,
      model,
      date: freeDate(deps.resultsDir, today(deps.now()), model),
      datasetHash: deps.datasetHash,
      promptHash: hash,
      effort: WRITING_EFFORT,
      maxTokens: WRITING_MAX_TOKENS,
      status: "partial",
      runs: {},
      thaiSample: [],
      judge: null,
    };
    const save = () => {
      file.status = deps.items.every((i) => file.runs[i.id] && isFinal(file.runs[i.id])) ? "complete" : "partial";
      file.thaiSample = sampleExplanations(deps.items, file.runs, model, { seed: JUDGE_SEED, size: THAI_SAMPLE_SIZE });
      if (stopReason) file.stopReason = stopReason;
      else delete file.stopReason;
      const p = writeResultFile(deps.resultsDir, file);
      if (!files.includes(p)) files.push(p);
    };

    const todo = deps.items.filter((i) => !(file.runs[i.id] && isFinal(file.runs[i.id])));
    if (todo.length === 0) log(`${model}: already complete in ${resultFileName(file.date, model)} (delete it to run again)`);
    else log(`${model}: ${todo.length} item(s) to check`);
    await pool(todo, concurrency, async (item) => {
      const request = writingRequestFor(model, item);
      if (!gate(maxCostOf(request))) return false;
      const before = file.runs[item.id];
      const { result, latencyMs, cost, unbilledCharge, uncertain } = await call(request);
      const timeouts = (before?.timeouts ?? 0) + (uncertain ? 1 : 0);
      const unbilledTotal = (before?.unbilledChargeMicroUsd ?? 0) + unbilledCharge;
      const run: ItemRun = {
        id: item.id,
        outcome: result.kind === "ok" ? "ok" : result.code,
        ...(result.model ? { servedModel: result.model } : {}),
        ...(result.usage ? { usage: result.usage } : {}),
        costMicroUsd: cost,
        latencyMs,
        ...(result.kind === "ok" ? { output: result.parsed } : {}),
        ...(timeouts ? { timeouts } : {}),
        ...(unbilledTotal ? { unbilledChargeMicroUsd: unbilledTotal } : {}),
      };
      file.runs[item.id] = run;
      save();
      return !stopReason;
    });
    if (Object.keys(file.runs).length > 0) save();

    if (judgeModel && file.status === "complete" && !stopReason) {
      if (file.judge && file.judge.model !== judgeModel) {
        // the earlier judge was paid for: its spend stays in the file and in the cap
        const old = file.judge.results.reduce((n, r) => n + charged(r), 0);
        file.judgePriorSpendMicroUsd = (file.judgePriorSpendMicroUsd ?? 0) + old;
        log(`${model}: judge results of ${file.judge.model} are replaced by ${judgeModel} (their cost is kept in the file)`);
      }
      const judge = file.judge && file.judge.model === judgeModel ? file.judge : { model: judgeModel, results: [] as JudgeResult[] };
      file.judge = judge;
      // final: ok, or JUDGE_TRIES tries without scores (left out of the rubric). "pending" = tried, billed, not final.
      const isJudgeFinal = (r: JudgeResult) => r.outcome !== "pending";
      const pending = file.thaiSample.filter((s) => !judge.results.some((r) => r.itemId === s.itemId && isJudgeFinal(r)));
      await pool(pending, concurrency, async (sample) => {
        const request = buildJudgeRequest(judgeModel, sample);
        const before = judge.results.find((r) => r.itemId === sample.itemId);
        let cost = before?.costMicroUsd ?? 0;
        let unbilled = before?.unbilledChargeMicroUsd ?? 0;
        for (let tries = (before?.tries ?? 0) + 1; tries <= JUDGE_TRIES; tries++) {
          if (!gate(maxCostOf(request))) return false;
          const c = await call(request);
          cost += c.cost;
          unbilled += c.unbilledCharge;
          const charges = { costMicroUsd: cost, ...(unbilled ? { unbilledChargeMicroUsd: unbilled } : {}), tries };
          const scores = c.result.kind === "ok" ? judgeScoresSchema.safeParse(c.result.parsed) : null;
          const usage = c.result.usage ? { usage: c.result.usage } : {};
          let entry: JudgeResult;
          if (c.result.kind === "ok" && scores?.success) entry = { itemId: sample.itemId, outcome: "ok", scores: scores.data, pass: samplePasses(scores.data), ...charges, ...usage };
          else if (tries === JUDGE_TRIES) entry = { itemId: sample.itemId, outcome: c.result.kind === "ok" ? "invalid" : c.result.code, pass: false, ...charges, ...usage };
          // saved at once with its cost, so a stop before the retry never loses a billed try (resume continues it)
          else entry = { itemId: sample.itemId, outcome: "pending", pass: false, ...charges, ...usage };
          judge.results = [...judge.results.filter((r) => r.itemId !== sample.itemId), entry];
          save();
          if (stopReason) return false;
          if (entry.outcome !== "pending") break;
        }
        return !stopReason;
      });
      save();
    }
  }

  if (deps.docPath) fs.writeFileSync(deps.docPath, renderEvalDoc({ datasetHash: deps.datasetHash, items: deps.items, results: readResultFiles(deps.resultsDir) }));
  if (stopReason) log(`stopped (${stopReason}): ${STOP_TEXT[stopReason]}; run again to continue`);
  return { status: stopReason ? "stopped" : "done", ...(stopReason ? { stopReason } : {}), spentMicroUsd: spent, capMicroUsd: cap, calls, files };
}
