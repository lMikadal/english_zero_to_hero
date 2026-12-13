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

  it("an explanation without Thai makes the answer unusable (PR 5 review: the route does not show it either)", () => {
    expect(scoreItem(i, run(out("My sister is a teacher.", [{ original: "is teacher", fix: "is a teacher", explainTh: "Use a before jobs." }])), MODEL)).toMatchObject({ status: "invalid", thaiOk: null });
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

  it("the bars: the plan's three, the usable-answer floor, and the review's over-correction, verdict and edge bars", () => {
    expect(BARS).toEqual({
      recall: 0.9,
      falseCorrectionRate: 0.05,
      falseEditItemRate: 0.1,
      verdictAccuracy: 0.9,
      edgeHandledShare: 7 / 9,
      thaiRubricPass: 13,
      thaiSampleSize: 15,
      thaiMinJudged: 12,
      validRate: 0.95,
    });
    const good = summarize(MODEL, dataset, runsFor(oracle));
    const all = { passed: 15, judged: 15, size: 15 };
    expect(evaluateBars(good, all)).toEqual({
      recall: "pass",
      falseCorrections: "pass",
      falseEdits: "pass",
      verdict: "pass",
      edge: "pass",
      thaiRubric: "pass",
      valid: "pass",
      overall: "pass",
    });
    expect(evaluateBars(good, null)).toMatchObject({ thaiRubric: "pending", overall: "pending" });
    expect(evaluateBars(good, { passed: 12, judged: 15, size: 15 })).toMatchObject({ thaiRubric: "fail", overall: "fail" });
    expect(evaluateBars(summarize(MODEL, dataset, runsFor(nullChecker)), all)).toMatchObject({ recall: "fail", overall: "fail" });
  });

  it("the Thai bar: failed judge calls are left out; fewer than 12 judged is pending; the 13/15 share applies to those judged", () => {
    const good = summarize(MODEL, dataset, runsFor(oracle));
    expect(evaluateBars(good, { passed: 11, judged: 11, size: 15 }).thaiRubric).toBe("pending");
    expect(evaluateBars(good, { passed: 11, judged: 12, size: 15 }).thaiRubric).toBe("pass");
    expect(evaluateBars(good, { passed: 10, judged: 12, size: 15 }).thaiRubric).toBe("fail");
  });

  it("a checker that rewrites everything fails (over-correction is caught)", () => {
    const rewrite = (i: EvalItem) =>
      i.expected.verdict === "not_checked"
        ? oracle(i)
        : out(`${acceptableSentences(i)[0]} Thank you.`, [{ original: i.text, fix: `${acceptableSentences(i)[0]} Thank you.`, type: "word_choice" }], { verdict: "needs_work" });
    const s = summarize(MODEL, dataset, runsFor(rewrite));
    const bars = evaluateBars(s, { passed: 15, judged: 15, size: 15 });
    expect(bars.overall).toBe("fail");
    expect(bars.falseCorrections).toBe("fail");
    expect(bars.verdict).toBe("fail");
  });

  it("a checker that never checks (always not_checked) fails", () => {
    const never = (i: EvalItem) => ({ inputIssue: "not_english", errors: [], corrected: i.text, verdict: "not_checked", praiseTh: "" });
    const bars = evaluateBars(summarize(MODEL, dataset, runsFor(never)), { passed: 15, judged: 15, size: 15 });
    expect(bars).toMatchObject({ recall: "fail", verdict: "fail", overall: "fail" });
  });
});

describe("denominators: an unusable answer on a labelled item is a miss, not dropped (review fix 4)", () => {
  const a = item("My sister is teacher.", [{ original: "is teacher", fix: ["is a teacher"], type: "missing_word" }]);
  const b = { ...item("He go home.", [{ original: "go", fix: ["goes"], type: "grammar" }]), id: "w901" };
  const good = out("My sister is a teacher.", [{ original: "is teacher", fix: "is a teacher" }]);

  it.each([
    ["refused", run(undefined, { id: "w901", outcome: "ai_refused" })],
    ["truncated", run(undefined, { id: "w901", outcome: "ai_truncated" })],
    ["an error", run(undefined, { id: "w901", outcome: "ai_busy", usage: undefined, costMicroUsd: 0 })],
    ["invalid output", run({ verdict: "correct" }, { id: "w901" })],
    ["another model", run(out("He goes home.", [{ original: "go", fix: "goes" }]), { id: "w901", servedModel: "claude-sonnet-5" })],
  ])("%s counts against recall and verdict accuracy", (_name, bad) => {
    const s = summarize(MODEL, [a, b], { w900: run(good), w901: bad });
    expect(s.recall).toBe(0.5);
    expect(s.labels).toBe(2);
    expect(s.verdictAccuracy).toBe(0.5);
    expect(s.validRate).toBe(0.5);
  });

  it("edge handling counts every edge item; one that was not answered is not handled", () => {
    const e1 = { ...item("ฉันชอบแมว", [], { verdict: "not_checked", inputIssue: ["not_english"] }), id: "w901", category: "edge" as const };
    const e2 = { ...e1, id: "w902" };
    const nc = { inputIssue: "not_english", errors: [], corrected: "ฉันชอบแมว", verdict: "not_checked", praiseTh: "" };
    const s = summarize(MODEL, [e1, e2], { w901: run(nc, { id: "w901" }), w902: run(undefined, { id: "w902", outcome: "ai_refused" }) });
    expect(s).toMatchObject({ edgeItems: 2, edgeHandled: 1, inputIssueAccuracy: 0.5 });
  });
});

describe("wider labels: per-edit alternatives, optional spans, contractions, accepted normal checks (review dataset fixes)", () => {
  it("an alternative edit on another span finds the error (brother -> sister instead of She -> He)", () => {
    const labels: EvalItem["expected"]["errors"] = [{ original: "She has", fix: ["He has"], type: "word_choice", alt: [{ original: "brother", fix: ["sister"] }] }];
    const text = "My brother is tall. She has short black hair.";
    expect(matchErrors(text, labels, [{ original: "brother", fix: "sister" }])).toMatchObject({ found: [true], falseCorrections: 0 });
    expect(matchErrors(text, labels, [{ original: "She", fix: "He" }])).toMatchObject({ found: [true], falseCorrections: 0 });
  });

  it("an edit on an optional span is neither required nor a false correction", () => {
    const i = item("Last weekend I go to the beach. It is great.", [{ original: "I go", fix: ["I went"], type: "grammar" }], {
      optional: [{ original: "It is great", fix: ["It was great"] }],
    });
    const both = scoreItem(i, run(out("Last weekend I went to the beach. It was great.", [{ original: "I go", fix: "I went" }, { original: "It is great", fix: "It was great" }])), MODEL);
    expect(both).toMatchObject({ found: 1, labels: 1, falseCorrections: 0, correctedOk: true });
    const one = scoreItem(i, run(out("Last weekend I went to the beach. It is great.", [{ original: "I go", fix: "I went" }])), MODEL);
    expect(one).toMatchObject({ found: 1, falseCorrections: 0, correctedOk: true });
  });

  it("a correct item whose only edit is on an optional span is not flagged", () => {
    const c = item("It was the best khao soi in my life!", [], { optional: [{ original: "in my life", fix: ["of my life"] }] });
    const s = scoreItem(c, run(out("It was the best khao soi of my life!", [{ original: "in my life", fix: "of my life" }])), MODEL);
    expect(s).toMatchObject({ flaggedCorrect: false, falseCorrections: 0, verdictOk: true });
  });

  it("contractions and full forms are the same correction (She's = She is)", () => {
    const labels: EvalItem["expected"]["errors"] = [{ original: "She are", fix: ["She is"], type: "grammar" }];
    expect(matchErrors("She are a student.", labels, [{ original: "She are", fix: "She's" }]).found).toEqual([true]);
    const they: EvalItem["expected"]["errors"] = [{ original: "They is", fix: ["They are"], type: "grammar" }];
    expect(matchErrors("They is kind.", they, [{ original: "They is", fix: "They're" }]).found).toEqual([true]);
  });

  it("an item expected not_checked that also accepts a normal check: a normal check is handled, not scored", () => {
    const mixed = { ...item("ฉันชอบ cat มาก", [], { verdict: "not_checked", inputIssue: ["not_english", "none"] }), category: "edge" as const };
    const normal = out("ฉันชอบ cat มาก", [], { inputIssue: "none" });
    expect(scoreItem(mixed, run(normal), MODEL)).toMatchObject({ status: "handled", inputIssueOk: true });
  });
});

describe("an incomplete run cannot pass (second review)", () => {
  it("verdict and edge accuracy divide by every dataset item; a missing item is wrong, and every bar is incomplete", () => {
    const runs = Object.fromEntries(dataset.slice(0, 40).map((i) => [i.id, run(oracle(i), { id: i.id })]));
    const s = summarize(MODEL, dataset, runs);
    expect(s.missing).toBe(dataset.length - 40);
    expect(s.verdictAccuracy).toBeCloseTo(40 / dataset.length);
    expect(s.edgeItems).toBe(dataset.filter((i) => i.category === "edge").length);
    const bars = evaluateBars(s, { passed: 15, judged: 15, size: 15 });
    expect(Object.values(bars).every((b) => b === "incomplete")).toBe(true);
  });
});
