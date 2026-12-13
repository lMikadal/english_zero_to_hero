// @vitest-environment node
// The paid run, tested with FakeClaudePort only: nothing here can reach the API (and vitest.network-guard.ts blocks it anyway).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeClaudePort, fakeError, fakeOk } from "../fake-client";
import type { AiUsage, CompleteResult } from "../port";
import type { EvalItem } from "./dataset";
import { promptHash, readResultFiles, resultFileName, type ResultFile } from "./results";
import { runEval, type EvalCallRecord, type RunDeps } from "./run";

const KEY = "test-key-not-real";
const NOW = new Date("2026-12-13T03:00:00Z");
const USAGE: AiUsage = { input: 1500, output: 300, cacheRead: 0, cacheWrite: 0 };

const item = (id: string, text: string, errors: EvalItem["expected"]["errors"] = []): EvalItem => ({
  id,
  category: errors.length ? "errors" : "correct",
  level: "A1",
  exerciseType: "free_write",
  task: "Write about your family.",
  targetWords: [],
  text,
  expected: { verdict: errors.length ? "errors" : "correct", inputIssue: ["none"], errors, alsoAccept: [] },
  tags: [],
  notes: "",
});
const ITEMS = [item("w001", "My sister is teacher.", [{ original: "is teacher", fix: ["is a teacher"], type: "missing_word" }]), item("w002", "I like rice.")];

const answers: Record<string, unknown> = {
  w001: {
    inputIssue: "none",
    errors: [{ type: "missing_word", original: "is teacher", fix: "is a teacher", explainTh: "หน้าอาชีพต้องมี a" }],
    corrected: "My sister is a teacher.",
    verdict: "minor_errors",
    praiseTh: "ดีมาก",
  },
  w002: { inputIssue: "none", errors: [], corrected: "I like rice.", verdict: "correct", praiseTh: "ประโยคถูกต้อง" },
};
const ok = (id: string, model = "claude-haiku-5-5", usage = USAGE): CompleteResult => fakeOk(answers[id], { model, usage });

let dir: string;
let records: EvalCallRecord[];
let logs: string[];
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-eval-"));
  records = [];
  logs = [];
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function deps(port: FakeClaudePort | null, env: Record<string, string | undefined>, over: Partial<RunDeps> = {}): RunDeps {
  let t = 0;
  return {
    env: { CONFIRM: "spend", ANTHROPIC_API_KEY: KEY, MODELS: "claude-haiku-5-5", CONCURRENCY: "1", ...env },
    port,
    items: ITEMS,
    datasetHash: "abc123abc123",
    resultsDir: dir,
    docPath: path.join(dir, "AI_EVAL.md"),
    now: () => NOW,
    clock: () => (t += 250),
    record: async (r) => {
      records.push(r);
    },
    log: (l) => logs.push(l),
    ...over,
  };
}
const fileOf = (model = "claude-haiku-5-5"): ResultFile => JSON.parse(fs.readFileSync(path.join(dir, resultFileName("2026-12-13", model)), "utf8")) as ResultFile;

describe("run refuses before any call", () => {
  it.each([
    ["no CONFIRM=spend", { CONFIRM: undefined }, /CONFIRM=spend/],
    ["CONFIRM is not exactly spend", { CONFIRM: "yes" }, /CONFIRM=spend/],
    ["no key", { ANTHROPIC_API_KEY: undefined }, /key/],
    ["under vitest", { VITEST: "true" }, /vitest|CI/],
    ["under CI", { CI: "true" }, /vitest|CI/],
    ["the fake client is configured", { AI_CLIENT: "fake" }, /AI_CLIENT/],
    ["no models", { MODELS: "" }, /MODELS/],
    ["an unknown model", { MODELS: "claude-haiku-5-5,gpt-9" }, /gpt-9/],
    ["JUDGE=1 without a judge model", { JUDGE: "1" }, /JUDGE_MODEL/],
    ["an unknown judge model", { JUDGE: "1", JUDGE_MODEL: "claude-haiku-4-5" }, /JUDGE_MODEL/],
    ["a bad CONCURRENCY", { CONCURRENCY: "50" }, /CONCURRENCY/],
  ])("%s", async (_name, env, reason) => {
    const fake = new FakeClaudePort();
    const r = await runEval(deps(fake, env));
    expect(r).toEqual({ status: "refused", reason: expect.stringMatching(reason) });
    expect(fake.calls).toHaveLength(0);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it("no port (no key reached the client)", async () => {
    expect(await runEval(deps(null, {}))).toMatchObject({ status: "refused" });
  });
});

describe("a run with the fake port", () => {
  it("checks every item through the writing request, writes the result file and the doc, and records each call as feature eval", async () => {
    const fake = new FakeClaudePort([ok("w001"), ok("w002")]);
    const r = await runEval(deps(fake, {}));
    expect(r).toMatchObject({ status: "done", calls: 2 });
    expect(fake.calls.map((c) => c.model)).toEqual(["claude-haiku-5-5", "claude-haiku-5-5"]);
    expect(fake.calls[0].messages[0].content).toContain("My sister is teacher.");
    expect(fake.calls[0].effort).toBeDefined();

    const f = fileOf();
    expect(f).toMatchObject({ format: 1, model: "claude-haiku-5-5", date: "2026-12-13", datasetHash: "abc123abc123", promptHash: promptHash(), status: "complete", judge: null });
    expect(f.runs.w001).toEqual({ id: "w001", outcome: "ok", servedModel: "claude-haiku-5-5", usage: USAGE, costMicroUsd: 300, latencyMs: 250, output: answers.w001 });
    expect(f.thaiSample.map((s) => s.itemId)).toEqual(["w001"]);
    expect(JSON.stringify(f)).not.toContain(KEY);

    expect(records).toEqual([
      { feature: "eval", model: "claude-haiku-5-5", usage: USAGE, costMicroUsd: 300, outcome: "ok" },
      { feature: "eval", model: "claude-haiku-5-5", usage: USAGE, costMicroUsd: 300, outcome: "ok" },
    ]);
    const doc = fs.readFileSync(path.join(dir, "AI_EVAL.md"), "utf8");
    expect(doc).toContain("claude-haiku-5-5");
    expect(doc).toContain("abc123abc123");
  });

  it("records failures too: a truncated answer with its billed usage, an HTTP error at cost 0", async () => {
    const fake = new FakeClaudePort([fakeError("ai_truncated", { usage: USAGE, model: "claude-haiku-5-5" }), fakeError("ai_busy")]);
    await runEval(deps(fake, {}));
    expect(records.map((r) => [r.outcome, r.costMicroUsd])).toEqual([
      ["ai_truncated", 300],
      ["ai_busy", 0],
    ]);
    // an unbilled error is not final: the file stays partial so a later run retries it
    expect(fileOf().status).toBe("partial");
  });

  it("a ledger that fails does not stop the run", async () => {
    const fake = new FakeClaudePort([ok("w001"), ok("w002")]);
    const r = await runEval(deps(fake, {}, { record: async () => Promise.reject(new Error("db down")) }));
    expect(r).toMatchObject({ status: "done", calls: 2 });
    expect(logs.join("\n")).toMatch(/ledger/);
  });

  it("stops when the cost reported so far would pass the printed estimate (the spend cap)", async () => {
    const huge: AiUsage = { input: 5_000_000, output: 0, cacheRead: 0, cacheWrite: 0 };
    const fake = new FakeClaudePort([ok("w001", "claude-haiku-5-5", huge), ok("w002")]);
    const r = await runEval(deps(fake, {}));
    expect(r).toMatchObject({ status: "stopped", stopReason: "spend_cap", calls: 1 });
    expect(fake.calls).toHaveLength(1);
    expect(fileOf().status).toBe("partial");
  });

  it("stops at the hard cap on calls (MAX_CALLS can only lower it)", async () => {
    const fake = new FakeClaudePort([ok("w001"), ok("w002")]);
    expect(await runEval(deps(fake, { MAX_CALLS: "1" }))).toMatchObject({ status: "stopped", stopReason: "call_cap", calls: 1 });
    expect(fake.calls).toHaveLength(1);
  });

  it("resumes a partial file: finished items are not paid again, unbilled errors are retried, earlier spend counts", async () => {
    const first = new FakeClaudePort([ok("w001"), fakeError("ai_busy")]);
    await runEval(deps(first, {}));
    const second = new FakeClaudePort([ok("w002")]);
    const r = await runEval(deps(second, {}, { now: () => new Date("2026-12-14T03:00:00Z") }));
    expect(second.calls).toHaveLength(1);
    expect(second.calls[0].messages[0].content).toContain("I like rice.");
    expect(r).toMatchObject({ status: "done", calls: 1, spentMicroUsd: 600 });
    expect(fileOf().status).toBe("complete");
    // continued in the same file, not a new one
    expect(readResultFiles(dir)).toHaveLength(1);
  });

  it("a complete file for the same dataset and prompt is not run again", async () => {
    await runEval(deps(new FakeClaudePort([ok("w001"), ok("w002")]), {}));
    const again = new FakeClaudePort();
    expect(await runEval(deps(again, {}))).toMatchObject({ status: "done", calls: 0 });
    expect(again.calls).toHaveLength(0);
  });

  it("a file for another dataset is left alone and a new run starts", async () => {
    await runEval(deps(new FakeClaudePort([ok("w001"), ok("w002")]), {}, { datasetHash: "000000000000" }));
    const fresh = new FakeClaudePort([ok("w001"), ok("w002")]);
    await runEval(deps(fresh, {}, { now: () => new Date("2026-12-15T03:00:00Z") }));
    expect(fresh.calls).toHaveLength(2);
    expect(readResultFiles(dir)).toHaveLength(2);
  });

  it("several models: one file each, cheapest first", async () => {
    const fake = new FakeClaudePort([ok("w001"), ok("w002"), ok("w001", "claude-sonnet-5-5"), ok("w002", "claude-sonnet-5-5")]);
    await runEval(deps(fake, { MODELS: "claude-sonnet-5-5,claude-haiku-5-5" }));
    expect(fake.calls.map((c) => c.model)).toEqual(["claude-haiku-5-5", "claude-haiku-5-5", "claude-sonnet-5-5", "claude-sonnet-5-5"]);
    expect(fileOf("claude-sonnet-5-5").status).toBe("complete");
  });

  it("an answer from another model (a fallback) is kept with the model that served it", async () => {
    const fake = new FakeClaudePort([ok("w001", "claude-sonnet-5"), ok("w002")]);
    await runEval(deps(fake, {}));
    expect(fileOf().runs.w001.servedModel).toBe("claude-sonnet-5");
  });

  it("with JUDGE=1 the judge model scores the sample and the scores land in the file; the judge counts in the caps", async () => {
    const judgeAnswer = { correct: 5, simple: 4, natural: 4, noteTh: "" };
    const fake = new FakeClaudePort([ok("w001"), ok("w002"), fakeOk(judgeAnswer, { model: "claude-sonnet-5-5", usage: USAGE })]);
    const r = await runEval(deps(fake, { JUDGE: "1", JUDGE_MODEL: "claude-sonnet-5-5" }));
    expect(r).toMatchObject({ status: "done", calls: 3 });
    expect(fake.calls[2].model).toBe("claude-sonnet-5-5");
    expect(fake.calls[2].messages[0].content).toContain("หน้าอาชีพต้องมี a");
    const f = fileOf();
    expect(f.judge).toEqual({ model: "claude-sonnet-5-5", results: [{ itemId: "w001", outcome: "ok", scores: judgeAnswer, pass: true, costMicroUsd: 6000, usage: USAGE }] });
    expect(records.at(-1)).toMatchObject({ feature: "eval", model: "claude-sonnet-5-5" });
    // a judge result is final: a second JUDGE=1 run calls nothing
    const again = new FakeClaudePort();
    await runEval(deps(again, { JUDGE: "1", JUDGE_MODEL: "claude-sonnet-5-5" }));
    expect(again.calls).toHaveLength(0);
  });
});
