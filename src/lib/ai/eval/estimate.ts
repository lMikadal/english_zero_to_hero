// The maximum cost of an eval run (`make ai-eval-estimate`), computed without any network: not even the token-counting
// endpoint. Method (printed with the table):
// - input tokens: characters / 3 for everything that is not Thai (English is about 4 characters per token, so this is
//   pessimistic), plus one token per Thai character (pessimistic too), rounded up, plus a fixed per-request overhead.
//   Counted: the system prompt, the user message and the JSON schema of the format.
// - output tokens: the full max_tokens of every call (thinking counts against it), the upper bound.
// - price: pricing.ts (the same table the ledger uses), per call, then summed.
// - the judge (only with JUDGE=1): 15 samples per model under test, 2 tries each; the explanation under review is bounded by one whole
//   answer of the model under test (its max_tokens). Without JUDGE_MODEL it is priced as the most expensive model.
import { AI_MODELS, type AiModel } from "../config";
import type { CompleteRequest } from "../port";
import { costMicroUsd } from "../pricing";
import { WRITING_MAX_TOKENS, buildWritingRequest } from "../writing/prompt";
import type { EvalItem } from "./dataset";
import { JUDGE_MAX_TOKENS, JUDGE_SYSTEM_PROMPT, JUDGE_FORMAT, JUDGE_TRIES } from "./judge";
import { BARS } from "./score";

/** per request: role markers, block wrappers and the structured-output instructions the API adds */
const REQUEST_OVERHEAD_TOKENS = 50;
const THAI = /[฀-๿]/g;

export function estimateTokens(text: string): number {
  const thai = (text.match(THAI) ?? []).length;
  return thai + Math.ceil((text.length - thai) / 3);
}

export function estimateInputTokens(req: Pick<CompleteRequest, "system" | "messages" | "format">): number {
  const messages = req.messages.reduce((n, m) => n + estimateTokens(typeof m.content === "string" ? m.content : JSON.stringify(m.content)), 0);
  return estimateTokens(req.system) + messages + (req.format ? estimateTokens(JSON.stringify(req.format)) : 0) + REQUEST_OVERHEAD_TOKENS;
}

export function writingRequestFor(model: AiModel, item: EvalItem): CompleteRequest {
  return buildWritingRequest({ model, prompt: item.task, learnerText: item.text, level: item.level, targetWords: item.targetWords });
}

/** Upper bound of one judge call: system + format + the longest learner text + a whole answer of the model under test. */
export function judgeInputTokensMax(items: EvalItem[]): number {
  const longest = Math.max(0, ...items.map((i) => estimateTokens(i.text)));
  return estimateTokens(JUDGE_SYSTEM_PROMPT) + estimateTokens(JSON.stringify(JUDGE_FORMAT)) + longest + WRITING_MAX_TOKENS + REQUEST_OVERHEAD_TOKENS;
}

export type EstimateRow = { kind: "check" | "judge"; model: AiModel; calls: number; inputTokens: number; maxOutputTokens: number; maxCostMicroUsd: number };
export type Estimate = { rows: EstimateRow[]; totalCalls: number; totalMaxCostMicroUsd: number; judgePricedAsMostExpensive: boolean };

const MOST_EXPENSIVE: AiModel = "claude-opus-5-5";

/** Sonnet and Opus go out with a server-side fallback (client.ts): another model may answer, at its own price. */
const HAS_FALLBACK: ReadonlySet<string> = new Set(["claude-sonnet-5-5", "claude-opus-5-5"]);
/** Not in the price table: pricing.ts prices it at the highest known rate of each kind. */
const FALLBACK_PRICE_ID = "server-side-fallback";

/**
 * The most one call can cost: its estimated input plus the full max_tokens, priced at the highest known rate when a
 * fallback model could answer. Used for the estimate (the cap) and for every reservation of the run, so both agree.
 */
export function maxCallCostMicroUsd(request: CompleteRequest): number {
  const priceAs = HAS_FALLBACK.has(request.model) ? FALLBACK_PRICE_ID : request.model;
  return costMicroUsd(priceAs, { input: estimateInputTokens(request), output: request.maxTokens, cacheRead: 0, cacheWrite: 0 });
}

/** The models in price order (cheapest first): AI_MODELS order. */
export function inPriceOrder(models: readonly AiModel[]): AiModel[] {
  return AI_MODELS.filter((m) => models.includes(m));
}

export function estimateRun(opts: { items: EvalItem[]; models: AiModel[]; judgeModel: AiModel | null; includeJudge: boolean }): Estimate {
  const rows: EstimateRow[] = inPriceOrder(opts.models).map((model) => {
    let inputTokens = 0;
    let cost = 0;
    for (const item of opts.items) {
      const request = writingRequestFor(model, item);
      inputTokens += estimateInputTokens(request);
      cost += maxCallCostMicroUsd(request);
    }
    return { kind: "check", model, calls: opts.items.length, inputTokens, maxOutputTokens: opts.items.length * WRITING_MAX_TOKENS, maxCostMicroUsd: cost };
  });
  if (opts.includeJudge && opts.models.length > 0) {
    const model = opts.judgeModel ?? MOST_EXPENSIVE;
    // a failed judge call is retried once (run.ts): two tries per sample is the bound
    const calls = JUDGE_TRIES * BARS.thaiSampleSize * opts.models.length;
    const perCall = judgeInputTokensMax(opts.items);
    rows.push({
      kind: "judge",
      model,
      calls,
      inputTokens: perCall * calls,
      maxOutputTokens: calls * JUDGE_MAX_TOKENS,
      maxCostMicroUsd: calls * costMicroUsd(HAS_FALLBACK.has(model) ? FALLBACK_PRICE_ID : model, { input: perCall, output: JUDGE_MAX_TOKENS, cacheRead: 0, cacheWrite: 0 }),
    });
  }
  return {
    rows,
    totalCalls: rows.reduce((n, r) => n + r.calls, 0),
    totalMaxCostMicroUsd: rows.reduce((n, r) => n + r.maxCostMicroUsd, 0),
    judgePricedAsMostExpensive: opts.includeJudge && opts.judgeModel === null,
  };
}

/** Dollars with 4 decimals, rounded up (an upper bound stays an upper bound). */
export function formatUsd(micro: number): string {
  return `$${(Math.ceil(micro / 100) / 10_000).toFixed(4)}`;
}

const num = (n: number) => n.toLocaleString("en-US");

export function formatEstimate(est: Estimate): string {
  const head = ["step", "model", "calls", "est. input tokens", "max output tokens", "max cost (USD)"];
  const body = est.rows.map((r) => [r.kind === "check" ? "writing check" : "judge (JUDGE=1 only)", r.model, num(r.calls), num(r.inputTokens), num(r.maxOutputTokens), formatUsd(r.maxCostMicroUsd)]);
  const withoutJudge = est.rows.filter((r) => r.kind === "check").reduce((n, r) => n + r.maxCostMicroUsd, 0);
  const checkCalls = est.rows.filter((r) => r.kind === "check").reduce((n, r) => n + r.calls, 0);
  const lines = [head, ...body];
  const widths = head.map((_, c) => Math.max(...lines.map((l) => l[c].length)));
  const row = (l: string[]) => l.map((cell, c) => (c >= 2 ? cell.padStart(widths[c]) : cell.padEnd(widths[c]))).join("  ");
  return [
    "AI writing-check eval: cost estimate (no network)",
    "",
    row(head),
    widths.map((w) => "-".repeat(w)).join("  "),
    ...body.map(row),
    "",
    `total without the judge: ${num(checkCalls)} calls, at most ${formatUsd(withoutJudge)}`,
    `total with the judge:    ${num(est.totalCalls)} calls, at most ${formatUsd(est.totalMaxCostMicroUsd)}`,
    "",
    "Method: input tokens = characters / 3 for non-Thai text + 1 token per Thai character, rounded up, + 50 per request",
    `(system prompt, user message and JSON schema counted); output = the full max_tokens of every call (${WRITING_MAX_TOKENS} per check,`,
    `${JUDGE_MAX_TOKENS} per judge call); prices from src/lib/ai/pricing.ts. Judge input includes one whole answer of the model under test;`,
    "each of the 15 judge samples per model is counted twice (a failed judge call is retried once).",
    ...(est.judgePricedAsMostExpensive ? ["No JUDGE_MODEL given: the judge row is priced as claude-opus-5-5, the most expensive model."] : []),
    "Sonnet and Opus are priced at the highest known rate (as Opus): a server-side fallback model may answer for them.",
    "This is an upper bound; nothing was sent.",
    "One exception: for Sonnet and Opus a server-side fallback (the API's own retry on another model) bills a refused first",
    "round that is not in the reported usage (src/lib/ai/pricing.ts header, plan 3.3), so the run cannot see it: if that happens,",
    "the true bill can exceed this bound. The eval client does no SDK retry, so one call is at most one request.",
  ].join("\n");
}

export type ParsedModels = { ok: true; models: AiModel[] } | { ok: false; reason: string };

/** A comma list of model ids; every id must be one the app accepts. */
export function parseModels(value: string | undefined, name: string): ParsedModels {
  const ids = (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) return { ok: false, reason: `${name} is empty: give one or more of ${AI_MODELS.join(", ")} (comma separated)` };
  const unknown = ids.filter((m) => !(AI_MODELS as readonly string[]).includes(m));
  if (unknown.length) return { ok: false, reason: `${name}: unknown model ${unknown.join(", ")} (accepted: ${AI_MODELS.join(", ")})` };
  return { ok: true, models: inPriceOrder(ids as AiModel[]) };
}

/** `make ai-eval-estimate`: MODELS (default: all three) and JUDGE_MODEL (default: priced as the most expensive). */
export function estimateFromEnv(items: EvalItem[], env: Readonly<Record<string, string | undefined>>): { ok: true; estimate: Estimate } | { ok: false; reason: string } {
  const models: ParsedModels = env.MODELS?.trim() ? parseModels(env.MODELS, "MODELS") : { ok: true, models: [...AI_MODELS] };
  if (!models.ok) return models;
  let judgeModel: AiModel | null = null;
  if (env.JUDGE_MODEL?.trim()) {
    const j = parseModels(env.JUDGE_MODEL, "JUDGE_MODEL");
    if (!j.ok) return j;
    if (j.models.length !== 1) return { ok: false, reason: "JUDGE_MODEL must be exactly one model" };
    judgeModel = j.models[0];
  }
  return { ok: true, estimate: estimateRun({ items, models: models.models, judgeModel, includeJudge: true }) };
}
