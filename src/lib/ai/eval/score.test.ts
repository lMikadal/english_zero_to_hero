// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DATASET_PATH, acceptableSentences, parseDataset, type EvalItem } from "./dataset";
import { BARS, evaluateBars, matchErrors, percentile, scoreItem, summarize, type ItemRun } from "./score";

const MODEL = "claude-haiku-5-5";
const root = path.resolve(import.meta.dirname, "../../../..");
const dataset = parseDataset(fs.readFileSync(path.join(root, DATASET_PATH), "utf8")).items;

const item = (text: string, errors: EvalItem["expected"]["errors"], over: Partial<EvalItem["expected"]> = {}): EvalItem => ({
  id: "w900",
  category: errors.length ? "errors" : "correct",
  level: "A1",
  exerciseType: "free_write",
  task: "Write about your family.",
  targetWords: [],
  text,
  expected: { verdict: errors.length ? "errors" : "correct", inputIssue: ["none"], errors, alsoAccept: [], ...over },
  tags: [],
  notes: "",
});

type Err = { original: string; fix: string; type?: string; explainTh?: string };
const out = (corrected: string, errors: Err[], over: Record<string, unknown> = {}) => ({
  inputIssue: "none",
  errors: errors.map((e) => ({ type: e.type ?? "grammar", original: e.original, fix: e.fix, explainTh: e.explainTh ?? "อธิบายสั้นๆ" })),
  corrected,
  verdict: errors.length ? "minor_errors" : "correct",
  praiseTh: "ดีมาก",
  ...over,
});
const run = (output: unknown, over: Partial<ItemRun> = {}): ItemRun => ({
  id: "w900",
  outcome: "ok",
  servedModel: MODEL,
  usage: { input: 1000, output: 200, cacheRead: 0, cacheWrite: 0 },
  costMicroUsd: 200,
  latencyMs: 1000,
  output,
  ...over,
});

/** What a perfect checker would answer: the labels themselves. */
function oracle(i: EvalItem): unknown {
  const issue = i.expected.inputIssue[0];
  if (i.expected.verdict === "not_checked") return { inputIssue: issue, errors: [], corrected: i.text, verdict: "not_checked", praiseTh: "" };
  return out(
    acceptableSentences(i)[0],
    i.expected.errors.map((e) => ({ original: e.original, fix: e.fix[0], type: e.type })),
    { inputIssue: issue },
  );
}
/** A checker that never finds anything. */
const nullChecker = (i: EvalItem) => out(i.text, [], { inputIssue: "none" });

describe("matchErrors: is each labelled error found, and is anything flagged outside the labels?", () => {
  const text = "My sister is teacher. She go to work by bus.";
  const labels: EvalItem["expected"]["errors"] = [
    { original: "is teacher", fix: ["is a teacher"], type: "missing_word" },
    { original: "go", fix: ["goes"], type: "grammar" },
  ];

  it("the exact labelled edits are found", () => {
    expect(matchErrors(text, labels, [{ original: "is teacher", fix: "is a teacher" }, { original: "go", fix: "goes" }])).toMatchObject({ found: [true, true], falseCorrections: 0 });
  });

  it("a narrower or wider span with the same result counts (tolerant of span choice)", () => {
    expect(matchErrors(text, labels, [{ original: "teacher", fix: "a teacher" }, { original: "She go to", fix: "She goes to" }])).toMatchObject({ found: [true, true], falseCorrections: 0 });
  });

  it("tolerates case and punctuation for non-punctuation labels, and any listed alternative fix", () => {
    const alt: EvalItem["expected"]["errors"] = [{ original: "is teacher", fix: ["is a teacher", "is the teacher"], type: "missing_word" }];
    expect(matchErrors(text, alt, [{ original: "Is teacher", fix: "is the teacher." }]).found).toEqual([true]);
  });

  it("a wrong fix on the right span is a miss but not a false correction", () => {
    expect(matchErrors(text, labels, [{ original: "go", fix: "went" }])).toMatchObject({ found: [false, false], falseCorrections: 0 });
  });

  it("an edit outside every labelled span is a false correction", () => {
    expect(matchErrors(text, labels, [{ original: "by bus", fix: "on the bus" }])).toMatchObject({ found: [false, false], falseCorrections: 1 });
  });

  it("one edit can fix two neighbouring labels at once", () => {
    const t = "i has two brothers.";
    const two: EvalItem["expected"]["errors"] = [
      { original: "i", fix: ["I"], type: "punctuation" },
      { original: "has", fix: ["have"], type: "grammar" },
    ];
    expect(matchErrors(t, two, [{ original: "i has", fix: "I have" }]).found).toEqual([true, true]);
    // fixing only the capital: the capital label is found, the verb label is not
    expect(matchErrors(t, two, [{ original: "i has", fix: "I has" }]).found).toEqual([true, false]);
  });

  it("punctuation and capital-letter labels are compared with case and punctuation", () => {
    const t = "i like it.";
    const cap: EvalItem["expected"]["errors"] = [{ original: "i", fix: ["I"], type: "punctuation" }];
    expect(matchErrors(t, cap, [{ original: "i", fix: "I" }]).found).toEqual([true]);
    expect(matchErrors(t, cap, [{ original: "i", fix: "i" }]).found).toEqual([false]);
  });

  it("a deletion (extra word) is found", () => {
    const t = "I am go to school.";
    expect(matchErrors(t, [{ original: "am go", fix: ["go"], type: "extra_word" }], [{ original: "am", fix: "" }]).found).toEqual([true]);
  });

  it("an edit quoting words that are not in the text: a miss, and false only when it shares no word with a label", () => {
    expect(matchErrors(text, labels, [{ original: "She go to school", fix: "She goes to school" }])).toMatchObject({ found: [false, false], falseCorrections: 0 });
    expect(matchErrors(text, labels, [{ original: "Monday morning", fix: "on Monday morning" }])).toMatchObject({ falseCorrections: 1 });
  });
});

describe("scoreItem", () => {
  const i = item("My sister is teacher.", [{ original: "is teacher", fix: ["is a teacher"], type: "missing_word" }]);

  it("a correct answer: found, verdict right, corrected sentence exact, Thai explanations", () => {
    const s = scoreItem(i, run(out("My sister is a teacher.", [{ original: "is teacher", fix: "is a teacher", explainTh: "หน้าอาชีพต้องมี a" }])), MODEL);
    expect(s).toMatchObject({ status: "scored", labels: 1, found: 1, falseCorrections: 0, verdictOk: true, correctedOk: true, thaiOk: true });
  });

  it("an explanation without Thai is not thaiOk", () => {
    expect(scoreItem(i, run(out("My sister is a teacher.", [{ original: "is teacher", fix: "is a teacher", explainTh: "Use a before jobs." }])), MODEL).thaiOk).toBe(false);
  });

  it("an over-correction on a correct sentence is flagged", () => {
    const c = item("I wanna go home.", []);
    const s = scoreItem(c, run(out("I want to go home.", [{ original: "wanna", fix: "want to" }])), MODEL);
    expect(s).toMatchObject({ status: "scored", flaggedCorrect: true, falseCorrections: 1, verdictOk: false, correctedOk: false });
    expect(scoreItem(c, run(out("I wanna go home.", [])), MODEL)).toMatchObject({ flaggedCorrect: false, correctedOk: true, verdictOk: true });
  });

  it("invalid output, refusals, truncation, errors and another serving model are not scored as answers", () => {
    expect(scoreItem(i, run({ verdict: "correct" }), MODEL).status).toBe("invalid");
    expect(scoreItem(i, run(undefined, { outcome: "ai_refused" }), MODEL).status).toBe("refused");
    expect(scoreItem(i, run(undefined, { outcome: "ai_truncated" }), MODEL).status).toBe("truncated");
    expect(scoreItem(i, run(undefined, { outcome: "ai_busy", usage: undefined, costMicroUsd: 0 }), MODEL).status).toBe("error");
    expect(scoreItem(i, run(out("My sister is a teacher.", []), { servedModel: "claude-sonnet-5" }), MODEL).status).toBe("wrong_model");
  });

  it("an accepted input issue with not_checked is 'handled'; a wrong one is scored as a miss", () => {
    const thai = item("ฉันชอบแมว", [], { verdict: "not_checked", inputIssue: ["not_english"] });
    const nc = { inputIssue: "not_english", errors: [], corrected: "ฉันชอบแมว", verdict: "not_checked", praiseTh: "" };
    expect(scoreItem(thai, run(nc), MODEL)).toMatchObject({ status: "handled", inputIssueOk: true });
    const wrong = scoreItem(i, run({ ...nc, corrected: i.text, inputIssue: "empty" }), MODEL);
    expect(wrong).toMatchObject({ status: "scored", found: 0, labels: 1, inputIssueOk: false, verdictOk: false });
  });
});

describe("summarize and the bars", () => {
  const runsFor = (answer: (i: EvalItem) => unknown) =>
    Object.fromEntries(dataset.map((i, n) => [i.id, run(answer(i), { id: i.id, latencyMs: (n + 1) * 10 })]));

  it("the oracle (the labels themselves) scores 100% recall, no false corrections, every sentence exact (the harness is wired)", () => {
    const s = summarize(MODEL, dataset, runsFor(oracle));
    expect(s.recall).toBe(1);
    expect(s.falseCorrectionRate).toBe(0);
    expect(s.falseCorrectionItemRate).toBe(0);
    expect(s.exactCorrectedRate).toBe(1);
    expect(s.verdictAccuracy).toBe(1);
    expect(s.validRate).toBe(1);
  });

  it("a checker that finds nothing scores 0 recall (the grader is not too lenient)", () => {
    const s = summarize(MODEL, dataset, runsFor(nullChecker));
    expect(s.recall).toBe(0);
    expect(s.falseCorrectionRate).toBe(0);
  });

  it("counts outcomes, cost per check and latency percentiles of answered calls", () => {
    const items = [item("I like rice.", []), { ...item("I like tea.", []), id: "w901" }, { ...item("I like milk.", []), id: "w902" }];
    const s = summarize(MODEL, items, {
      w900: run(out("I like rice.", []), { latencyMs: 100, costMicroUsd: 300 }),
      w901: run(undefined, { id: "w901", outcome: "ai_truncated", costMicroUsd: 900, latencyMs: 5000 }),
    });
    expect(s).toMatchObject({ items: 3, calls: 2, scored: 1, truncated: 1, missing: 1, totalCostMicroUsd: 1200, costPerCheckMicroUsd: 600, latencyP50Ms: 100, latencyP95Ms: 100 });
    expect(s.validRate).toBeCloseTo(1 / 3);
  });

  it("percentile is nearest-rank", () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([5, 1, 3, 2, 4], 95)).toBe(5);
    expect(percentile([], 50)).toBeNull();
  });

  it("the bars are the plan's (recall >= 90%, false corrections <= 5%, Thai rubric >= 13/15) plus a valid-output floor", () => {
    expect(BARS).toEqual({ recall: 0.9, falseCorrectionRate: 0.05, thaiRubricPass: 13, thaiSampleSize: 15, validRate: 0.95 });
    const good = summarize(MODEL, dataset, runsFor(oracle));
    expect(evaluateBars(good, { passed: 13, size: 15 })).toMatchObject({ recall: "pass", falseCorrections: "pass", thaiRubric: "pass", valid: "pass", overall: "pass" });
    expect(evaluateBars(good, null)).toMatchObject({ thaiRubric: "pending", overall: "pending" });
    expect(evaluateBars(good, { passed: 12, size: 15 })).toMatchObject({ thaiRubric: "fail", overall: "fail" });
    expect(evaluateBars(summarize(MODEL, dataset, runsFor(nullChecker)), null)).toMatchObject({ recall: "fail", overall: "fail" });
  });
});
