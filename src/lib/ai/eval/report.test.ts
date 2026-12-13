// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderEvalDoc } from "./report";
import { DATASET_PATH, datasetHash, parseDataset, type EvalItem } from "./dataset";
import { RESULTS_DIR, promptHash, readResultFiles, type ResultFile } from "./results";
import type { ItemRun } from "./score";

const root = path.resolve(import.meta.dirname, "../../../..");

const item = (id: string, text: string, errors: EvalItem["expected"]["errors"] = []): EvalItem => ({
  id,
  category: errors.length ? "errors" : "correct",
  level: "A1",
  exerciseType: "free_write",
  task: "t",
  targetWords: [],
  text,
  expected: { verdict: errors.length ? "errors" : "correct", inputIssue: ["none"], errors, alsoAccept: [] },
  tags: [],
  notes: "",
});
const ITEMS = [item("w001", "My sister is teacher.", [{ original: "is teacher", fix: ["is a teacher"], type: "missing_word" }]), item("w002", "I like rice.")];

const right: Record<string, unknown> = {
  w001: { inputIssue: "none", errors: [{ type: "missing_word", original: "is teacher", fix: "is a teacher", explainTh: "ต้องมี a" }], corrected: "My sister is a teacher.", verdict: "minor_errors", praiseTh: "ดี" },
  w002: { inputIssue: "none", errors: [], corrected: "I like rice.", verdict: "correct", praiseTh: "ดี" },
};
const overCorrects = { inputIssue: "none", errors: [{ type: "word_choice", original: "like", fix: "love", explainTh: "ใช้ love ดีกว่า" }], corrected: "I love rice.", verdict: "minor_errors", praiseTh: "ดี" };

function result(model: ResultFile["model"], outputs: Record<string, unknown>, cost: number, over: Partial<ResultFile> = {}): ResultFile {
  const runs: Record<string, ItemRun> = Object.fromEntries(
    Object.entries(outputs).map(([id, output]) => [id, { id, outcome: "ok", servedModel: model, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }, costMicroUsd: cost, latencyMs: 900, output }]),
  );
  const pass = { correct: 5 as const, simple: 5 as const, natural: 5 as const, noteTh: "" };
  return {
    format: 1,
    model,
    date: "2026-12-20",
    datasetHash: "abc123abc123",
    promptHash: promptHash(),
    effort: "medium",
    maxTokens: 2000,
    status: "complete",
    runs,
    thaiSample: [{ itemId: "w001", learnerText: "My sister is teacher.", original: "is teacher", fix: "is a teacher", explainTh: "ต้องมี a" }],
    judge: {
      model: "claude-opus-5-5",
      results: Array.from({ length: 15 }, (_, n) => ({ itemId: `w${n}`, outcome: "ok" as const, scores: pass, pass: true, costMicroUsd: 10 })),
    },
    ...over,
  };
}

describe("docs/AI_EVAL.md generator", () => {
  it("with no result: how to run, the bars and 'no run yet'", () => {
    const doc = renderEvalDoc({ datasetHash: "abc123abc123", items: ITEMS, results: [] });
    expect(doc).toMatch(/make ai-eval-estimate/);
    expect(doc).toMatch(/make ai-eval CONFIRM=spend MODELS=/);
    expect(doc).toMatch(/90%/);
    expect(doc).toMatch(/5%/);
    expect(doc).toMatch(/13\/15/);
    expect(doc).toMatch(/ยังไม่มีการรัน/);
    expect(doc).toContain("abc123abc123");
  });

  it("the committed docs/AI_EVAL.md is the generator's output (regenerate after changing it)", () => {
    const committed = fs.readFileSync(path.join(root, "docs/AI_EVAL.md"), "utf8");
    const text = fs.readFileSync(path.join(root, DATASET_PATH), "utf8");
    const expected = renderEvalDoc({ datasetHash: datasetHash(text), items: parseDataset(text).items, results: readResultFiles(path.join(root, RESULTS_DIR)) });
    // out of date: run `make ai-eval-doc`
    expect(committed).toBe(expected);
  });

  it("a table per model with metrics and pass/fail per bar; the cheapest model that passes all bars wins", () => {
    const doc = renderEvalDoc({
      datasetHash: "abc123abc123",
      items: ITEMS,
      results: [result("claude-haiku-5-5", { w001: right.w001, w002: overCorrects }, 100), result("claude-sonnet-5-5", right, 2000), result("claude-opus-5-5", right, 4000)],
    });
    expect(doc).toMatch(/### claude-haiku-5-5/);
    expect(doc).toMatch(/### claude-sonnet-5-5/);
    expect(doc).toMatch(/recall[^\n]*100\.0%[^\n]*pass/i);
    expect(doc).toMatch(/false corrections[^\n]*100\.0%[^\n]*fail/i);
    expect(doc).toMatch(/2026-12-20/);
    expect(doc).toMatch(/cheapest model that passes every bar: \*\*claude-sonnet-5-5\*\*/i);
    expect(doc).toMatch(/judged 15 of 15/);
    expect(doc).toMatch(/verdict right \(bar ≥ 90%\)[^\n]*pass/);
    expect(doc).toMatch(/extra edits[^\n]*\(bar ≤ 10%\)/);
    expect(doc).toMatch(/unusual input handled[^\n]*\(bar ≥ 7\/9\)/);
    // the Thai sample is shown for the owner to read
    expect(doc).toContain("ต้องมี a");
  });

  it("without the judge the Thai bar is pending and no model is declared the winner", () => {
    const doc = renderEvalDoc({ datasetHash: "abc123abc123", items: ITEMS, results: [result("claude-haiku-5-5", right, 100, { judge: null })] });
    expect(doc).toMatch(/pending/);
    expect(doc).toMatch(/no model passes every bar yet/i);
  });

  it("only results for the current dataset and prompt count; a partial run is marked", () => {
    const doc = renderEvalDoc({
      datasetHash: "abc123abc123",
      items: ITEMS,
      results: [result("claude-haiku-5-5", right, 100, { datasetHash: "000000000000" }), result("claude-sonnet-5-5", { w001: right.w001 }, 100, { status: "partial" })],
    });
    expect(doc).not.toMatch(/### claude-haiku-5-5/);
    expect(doc).toMatch(/### claude-sonnet-5-5 \(incomplete/);
  });
});

describe("an incomplete run in the doc (second review)", () => {
  it("says incomplete: n of N, and no bar passes", () => {
    const doc = renderEvalDoc({ datasetHash: "abc123abc123", items: ITEMS, results: [result("claude-sonnet-5-5", { w001: right.w001 }, 2000, { status: "partial" })] });
    expect(doc).toMatch(/incomplete: 1 of 2/);
    expect(doc).not.toMatch(/\| pass \|/);
    expect(doc).toMatch(/no model passes every bar yet/i);
  });
});
