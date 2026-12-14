import { describe, expect, it } from "vitest";
import { costMicroUsd } from "../pricing";
import { WRITING_MAX_TOKENS, buildWritingRequest } from "../writing/prompt";
import type { EvalItem } from "./dataset";
import { maxCallCostMicroUsd, estimateFromEnv, estimateInputTokens, estimateRun, estimateTokens, formatEstimate, formatUsd, writingRequestFor } from "./estimate";
import { JUDGE_MAX_TOKENS } from "./judge";
import { BARS } from "./score";

const item = (id: string, text: string): EvalItem => ({
  id,
  category: "correct",
  level: "preA1",
  exerciseType: "free_write",
  task: "Write about you.",
  targetWords: [],
  text,
  expected: { verdict: "correct", inputIssue: ["none"], errors: [], alsoAccept: [] },
  tags: [],
  notes: "",
});
const items = [item("w001", "I like rice."), item("w002", "My name is Dao.")];

describe("token estimate (no network: never the token-counting endpoint)", () => {
  it("English: characters / 3, rounded up; Thai: one token per character (pessimistic)", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("abc")).toBe(1);
    expect(estimateTokens("abcd")).toBe(2);
    expect(estimateTokens("สวัสดี")).toBe(6);
    expect(estimateTokens("hi สวัสดี")).toBe(7);
  });

  it("every other non-ASCII character: 3 tokens each, counted by code point (CJK, emoji, accents, dashes)", () => {
    expect(estimateTokens("中")).toBe(3);
    expect(estimateTokens("中文")).toBe(6);
    expect(estimateTokens("😀")).toBe(3); // one code point, two UTF-16 units
    expect(estimateTokens("👍🏽")).toBe(6); // two code points
    expect(estimateTokens("é")).toBe(3);
    expect(estimateTokens("a–b")).toBe(1 + 3); // 2 ASCII -> 1, the en dash -> 3
    expect(estimateTokens("hi สวัสดี 中")).toBe(2 + 6 + 3); // 4 ASCII (h, i, two spaces) -> 2
  });

  it("no character costs less than the rule says: ASCII never above 1/3 per char, the rest never below 1", () => {
    for (const c of ["a", "<", " ", "\n"]) expect(estimateTokens(c.repeat(300))).toBe(100);
    for (const c of ["ก", "中", "😀", "é", "–", "€"]) expect(estimateTokens(c.repeat(300))).toBeGreaterThanOrEqual(300);
  });

  it("a request's input = system + messages + the JSON schema + a fixed overhead", () => {
    const req = buildWritingRequest({ model: "claude-haiku-5-5", prompt: "t", learnerText: "I like rice.", level: "preA1", targetWords: [] });
    const parts = estimateTokens(req.system) + estimateTokens(req.messages[0].content as string) + estimateTokens(JSON.stringify(req.format));
    expect(estimateInputTokens(req)).toBeGreaterThan(parts);
    expect(estimateInputTokens(req)).toBeLessThan(parts + 100);
  });
});

describe("estimateRun: the maximum cost of a run", () => {
  it("one call per item per model, each priced at its estimated input plus the full max_tokens", () => {
    const est = estimateRun({ items, models: ["claude-haiku-5-5"], judgeModel: null, includeJudge: false });
    const expected = items.reduce((sum, i) => sum + costMicroUsd("claude-haiku-5-5", { input: estimateInputTokens(writingRequestFor("claude-haiku-5-5", i)), output: WRITING_MAX_TOKENS, cacheRead: 0, cacheWrite: 0 }), 0);
    expect(est.rows).toEqual([
      expect.objectContaining({ kind: "check", model: "claude-haiku-5-5", calls: 2, maxOutputTokens: 2 * WRITING_MAX_TOKENS, maxCostMicroUsd: expected }),
    ]);
    expect(est.totalCalls).toBe(2);
    expect(est.totalMaxCostMicroUsd).toBe(expected);
  });

  it("the judge row: 15 samples per model under test, each at most 2 tries (a failed judge call is retried once), priced with the judge model", () => {
    const est = estimateRun({ items, models: ["claude-haiku-5-5", "claude-sonnet-5-5"], judgeModel: "claude-sonnet-5-5", includeJudge: true });
    const judge = est.rows.find((r) => r.kind === "judge")!;
    expect(judge).toMatchObject({ model: "claude-sonnet-5-5", calls: 2 * 2 * BARS.thaiSampleSize, maxOutputTokens: 2 * 2 * BARS.thaiSampleSize * JUDGE_MAX_TOKENS });
    // every judged explanation is at most one whole answer of the model under test
    expect(judge.inputTokens / judge.calls).toBeGreaterThan(WRITING_MAX_TOKENS);
    expect(est.totalCalls).toBe(4 + 60);
    expect(est.totalMaxCostMicroUsd).toBe(est.rows.reduce((s, r) => s + r.maxCostMicroUsd, 0));
  });

  it("without a judge model the judge row is priced as the most expensive model (an upper bound)", () => {
    const est = estimateRun({ items, models: ["claude-haiku-5-5"], judgeModel: null, includeJudge: true });
    expect(est.rows.find((r) => r.kind === "judge")).toMatchObject({ model: "claude-opus-5-5" });
  });
});

describe("formatEstimate", () => {
  it("prints a table, the method, the totals and that nothing was sent", () => {
    const text = formatEstimate(estimateRun({ items, models: ["claude-haiku-5-5"], judgeModel: null, includeJudge: true }));
    expect(text).toMatch(/claude-haiku-5-5/);
    expect(text).toMatch(/judge/);
    expect(text).toMatch(/characters \/ 3/);
    expect(text).toMatch(/Thai/);
    expect(text).toMatch(/total without the judge/);
    expect(text).toMatch(/total with the judge/);
    expect(text).toMatch(/this is an upper bound; nothing was sent/i);
    // the refused first round of a server-side fallback is billed but not in the reported usage (pricing.ts header)
    expect(text).toMatch(/fallback/);
    expect(text).toMatch(/can exceed/);
  });

  it("formats micro-USD as dollars, rounded up to the cent's hundredth", () => {
    expect(formatUsd(0)).toBe("$0.0000");
    expect(formatUsd(1)).toBe("$0.0001");
    expect(formatUsd(1_234_567)).toBe("$1.2346");
  });
});

describe("estimateFromEnv (what `make ai-eval-estimate` prints)", () => {
  it("defaults to all three models and prices the judge at the most expensive model", () => {
    const r = estimateFromEnv(items, {});
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.estimate.rows.filter((x) => x.kind === "check").map((x) => x.model)).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"]);
    expect(r.estimate.rows.find((x) => x.kind === "judge")).toMatchObject({ model: "claude-opus-5-5" });
  });

  it("uses MODELS and JUDGE_MODEL when given, and rejects unknown ones", () => {
    const r = estimateFromEnv(items, { MODELS: "claude-sonnet-5-5", JUDGE_MODEL: "claude-haiku-5-5" });
    expect(r.ok && r.estimate.rows.map((x) => [x.kind, x.model])).toEqual([
      ["check", "claude-sonnet-5-5"],
      ["judge", "claude-haiku-5-5"],
    ]);
    expect(estimateFromEnv(items, { MODELS: "gpt-9" })).toEqual({ ok: false, reason: expect.stringMatching(/gpt-9/) });
  });
});

describe("models with a server-side fallback are reserved at the highest known rate (second review)", () => {
  const usage = (req: ReturnType<typeof writingRequestFor>) => ({ input: estimateInputTokens(req), output: req.maxTokens, cacheRead: 0, cacheWrite: 0 });
  it("Sonnet and Opus calls are priced as an unknown (fallback) model; Haiku, which has no fallback, at its own rate", () => {
    for (const model of ["claude-sonnet-5-5", "claude-opus-5-5"] as const) {
      const req = writingRequestFor(model, items[0]);
      expect(maxCallCostMicroUsd(req)).toBe(costMicroUsd("a-fallback-model", usage(req)));
    }
    const haiku = writingRequestFor("claude-haiku-5-5", items[0]);
    expect(maxCallCostMicroUsd(haiku)).toBe(costMicroUsd("claude-haiku-5-5", usage(haiku)));
    expect(maxCallCostMicroUsd(writingRequestFor("claude-sonnet-5-5", items[0]))).toBeGreaterThan(costMicroUsd("claude-sonnet-5-5", usage(writingRequestFor("claude-sonnet-5-5", items[0]))));
  });

  it("the estimate row (the cap) uses the same price as the reservation", () => {
    const est = estimateRun({ items, models: ["claude-sonnet-5-5"], judgeModel: null, includeJudge: false });
    expect(est.rows[0].maxCostMicroUsd).toBe(items.reduce((n, i) => n + maxCallCostMicroUsd(writingRequestFor("claude-sonnet-5-5", i)), 0));
    expect(formatEstimate(est)).toMatch(/highest known rate/);
  });
});
