// The paid eval run (`make ai-eval CONFIRM=spend MODELS=...`, docs/AI_EVAL.md). SERVER ONLY. Everything is injected
// (environment, port, clock, files, ledger) so the whole run is tested with FakeClaudePort (run.test.ts).
// Safety, in order:
// 1. Refuses unless CONFIRM=spend, not under vitest or CI, a key is configured, the client is not the fake, and the
//    MODELS / JUDGE / JUDGE_MODEL / CONCURRENCY / MAX_CALLS settings are valid. Nothing is called or written before.
// 2. Prints the same estimate as `make ai-eval-estimate` for exactly this run. That estimate is the spend cap: a call
//    starts only when the cost reported so far (earlier runs of these files included) + the maximum of the calls in
//    flight + its own maximum stays within it. The hard cap on calls is the number the estimate planned (MAX_CALLS can
//    only lower it).
// 3. Bounded concurrency (CONCURRENCY, default 2, at most 4). Requests go through the port only.
// 4. Every call is recorded with feature `eval` when a ledger is given (optional); a ledger failure is logged once and
//    never stops the run.
// 5. After every call the result file is written (atomic), so a stopped or crashed run is continued, not paid again.
import fs from "node:fs";
import path from "node:path";
import { readAiConfig, type AiModel } from "../config";
import type { AiErrorCode, AiUsage, ClaudePort, CompleteRequest } from "../port";
import { costMicroUsd } from "../pricing";
import { WRITING_EFFORT, WRITING_MAX_TOKENS } from "../writing/prompt";
import type { EvalItem } from "./dataset";
import { estimateInputTokens, estimateRun, formatEstimate, parseModels, writingRequestFor } from "./estimate";
import { JUDGE_MAX_TOKENS, JUDGE_SEED, THAI_SAMPLE_SIZE, buildJudgeRequest, judgeScoresSchema, sampleExplanations, samplePasses, type JudgeResult } from "./judge";
import { renderEvalDoc } from "./report";
import { promptHash, readResultFiles, resultFileName, writeResultFile, type ResultFile } from "./results";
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
};

export type RunOutcome =
  | { status: "refused"; reason: string }
  | { status: "done" | "stopped"; stopReason?: "spend_cap" | "call_cap"; spentMicroUsd: number; capMicroUsd: number; calls: number; files: string[] };

type Options = { models: AiModel[]; judgeModel: AiModel | null; concurrency: number; maxCalls: number | null };

const NO_USAGE: AiUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

function readOptions(env: RunDeps["env"], port: ClaudePort | null): { ok: true; options: Options } | { ok: false; reason: string } {
  if (env.CONFIRM !== "spend") return { ok: false, reason: "this run spends money on the owner's Claude account: set CONFIRM=spend after the owner approved the estimate (make ai-eval-estimate)" };
  if (env.VITEST || env.CI) return { ok: false, reason: "refused under vitest or CI: the paid run is only started by hand" };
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
/** A run with a final answer: ok, or a failure the API billed. An unbilled error is retried by the next run. */
const isFinal = (r: { outcome: string; usage?: AiUsage }) => r.outcome === "ok" || r.usage !== undefined;
const fileCost = (f: ResultFile) => Object.values(f.runs).reduce((n, r) => n + r.costMicroUsd, 0) + (f.judge?.results ?? []).reduce((n, r) => n + r.costMicroUsd, 0);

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
  const { models, judgeModel, concurrency, maxCalls } = checked.options;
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
  let stopReason: "spend_cap" | "call_cap" | undefined;
  let ledgerWarned = false;
  const files: string[] = [];

  /** May a call with this maximum cost start now? Sets stopReason when not. */
  const gate = (maxCost: number): boolean => {
    if (stopReason) return false;
    if (calls >= callCap) stopReason = "call_cap";
    else if (spent + reserved + maxCost > cap) stopReason = "spend_cap";
    return stopReason === undefined;
  };

  async function call(request: CompleteRequest): Promise<{ result: Awaited<ReturnType<ClaudePort["complete"]>>; latencyMs: number; cost: number }> {
    const maxCost = costMicroUsd(request.model, { input: estimateInputTokens(request), output: request.maxTokens, cacheRead: 0, cacheWrite: 0 });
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
    spent += cost;
    if (deps.record) {
      try {
        await deps.record({ feature: "eval", model: servedModel, usage: usage ?? NO_USAGE, costMicroUsd: cost, outcome: result.kind === "ok" ? "ok" : result.code });
      } catch {
        if (!ledgerWarned) log("ai ledger write failed (eval): the run goes on; these calls are missing from ai_calls");
        ledgerWarned = true;
      }
    }
    return { result, latencyMs, cost };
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
      const p = writeResultFile(deps.resultsDir, file);
      if (!files.includes(p)) files.push(p);
    };

    const todo = deps.items.filter((i) => !(file.runs[i.id] && isFinal(file.runs[i.id])));
    if (todo.length === 0) log(`${model}: already complete in ${resultFileName(file.date, model)} (delete it to run again)`);
    else log(`${model}: ${todo.length} item(s) to check`);
    await pool(todo, concurrency, async (item) => {
      const request = writingRequestFor(model, item);
      const maxCost = costMicroUsd(model, { input: estimateInputTokens(request), output: request.maxTokens, cacheRead: 0, cacheWrite: 0 });
      if (!gate(maxCost)) return false;
      const { result, latencyMs, cost } = await call(request);
      const run: ItemRun = {
        id: item.id,
        outcome: result.kind === "ok" ? "ok" : result.code,
        ...(result.model ? { servedModel: result.model } : {}),
        ...(result.usage ? { usage: result.usage } : {}),
        costMicroUsd: cost,
        latencyMs,
        ...(result.kind === "ok" ? { output: result.parsed } : {}),
      };
      file.runs[item.id] = run;
      save();
      return true;
    });
    if (Object.keys(file.runs).length > 0) save();

    if (judgeModel && file.status === "complete" && !stopReason) {
      if (file.judge && file.judge.model !== judgeModel) log(`${model}: judge results of ${file.judge.model} are replaced by ${judgeModel}`);
      const judge = file.judge && file.judge.model === judgeModel ? file.judge : { model: judgeModel, results: [] as JudgeResult[] };
      file.judge = judge;
      const pending = file.thaiSample.filter((s) => !judge.results.some((r) => r.itemId === s.itemId && isFinal(r)));
      await pool(pending, concurrency, async (sample) => {
        const request = buildJudgeRequest(judgeModel, sample);
        const maxCost = costMicroUsd(judgeModel, { input: estimateInputTokens(request), output: JUDGE_MAX_TOKENS, cacheRead: 0, cacheWrite: 0 });
        if (!gate(maxCost)) return false;
        const { result, cost } = await call(request);
        let entry: JudgeResult;
        if (result.kind === "ok") {
          const scores = judgeScoresSchema.safeParse(result.parsed);
          entry = scores.success
            ? { itemId: sample.itemId, outcome: "ok", scores: scores.data, pass: samplePasses(scores.data), costMicroUsd: cost, usage: result.usage }
            : { itemId: sample.itemId, outcome: "invalid", pass: false, costMicroUsd: cost, usage: result.usage };
        } else entry = { itemId: sample.itemId, outcome: result.code, pass: false, costMicroUsd: cost, ...(result.usage ? { usage: result.usage } : {}) };
        judge.results = [...judge.results.filter((r) => r.itemId !== sample.itemId), entry];
        save();
        return true;
      });
    }
  }

  if (deps.docPath) fs.writeFileSync(deps.docPath, renderEvalDoc({ datasetHash: deps.datasetHash, items: deps.items, results: readResultFiles(deps.resultsDir) }));
  if (stopReason) log(`stopped: ${stopReason === "spend_cap" ? "the next call could pass the printed estimate" : "the cap on calls was reached"}; run again to continue`);
  return { status: stopReason ? "stopped" : "done", ...(stopReason ? { stopReason } : {}), spentMicroUsd: spent, capMicroUsd: cap, calls, files };
}
