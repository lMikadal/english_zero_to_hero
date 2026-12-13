// Scoring of the writing-check eval (docs/plans/ai-plan.md 4.2, evals/writing/README.md "How answers are scored").
// Pure: model outputs in, numbers out. No network, no clock.
import type { AiErrorCode, AiUsage } from "../port";
import { hasThai, parseWritingFeedback } from "../writing/schema";
import { acceptableSentences, findSpans, type ErrorLabel, type EvalItem, type OptionalSpan, type Span } from "./dataset";

/** One call of the model under test for one item, as stored in the result file. */
export type ItemRun = {
  id: string;
  outcome: "ok" | AiErrorCode;
  /** the model that answered (a server-side fallback can answer for Sonnet and Opus) */
  servedModel?: string;
  /** what the API reported; absent when no message came back (HTTP error, network, timeout) */
  usage?: AiUsage;
  costMicroUsd: number;
  latencyMs: number;
  /** the parsed JSON answer (ok only), not yet validated */
  output?: unknown;
  /** calls of this item that ended with no usage and may still have been billed (ai_timeout, ai_unavailable); 2 = final */
  timeouts?: number;
  /** what such calls were charged to the spend cap (their full maximum, pessimistic); not a measured cost */
  unbilledChargeMicroUsd?: number;
};

export type ItemStatus = "scored" | "handled" | "invalid" | "refused" | "truncated" | "error" | "wrong_model";

export type ItemScore = {
  id: string;
  status: ItemStatus;
  labels: number;
  found: number;
  foundLabels: boolean[];
  falseCorrections: number;
  /** expected-correct items only: did the model flag anything */
  flaggedCorrect: boolean | null;
  verdictOk: boolean | null;
  correctedOk: boolean | null;
  inputIssueOk: boolean | null;
  /** every explanation (and the praise, when any) has Thai script; null when there is nothing to explain */
  thaiOk: boolean | null;
  issues?: string[];
};

/**
 * The plan's bars (4.2: recall, false corrections, Thai rubric), the usable-answer floor (PR 4), and three bars added in
 * the PR 4 review (the coordinator's decision, not the owner's): extra edits on items that have errors, verdict accuracy
 * and edge-case handling. The Thai rubric needs 13/15 of the judged sample; a failed judge call is left out, and with
 * fewer than 12 judged the bar stays pending.
 */
export const BARS = {
  recall: 0.9,
  falseCorrectionRate: 0.05,
  falseEditItemRate: 0.1,
  verdictAccuracy: 0.9,
  edgeHandledShare: 7 / 9,
  thaiRubricPass: 13,
  thaiSampleSize: 15,
  thaiMinJudged: 12,
  validRate: 0.95,
} as const;

/** Short forms a teacher writes either way ("She's" = "She is"). Only the unambiguous ones. */
const CONTRACTIONS: Array<[RegExp, string]> = [
  [/\b(i)'m\b/gi, "$1 am"],
  [/\b(you|we|they)'re\b/gi, "$1 are"],
  [/\b(he|she|it|that|there|what|who)'s\b/gi, "$1 is"],
  [/\b(i|you|we|they)'ve\b/gi, "$1 have"],
  [/\b(i|you|he|she|it|we|they)'ll\b/gi, "$1 will"],
  [/\bcan't\b/gi, "cannot"],
  [/\bwon't\b/gi, "will not"],
  [/\b(do|does|did|is|are|was|were|has|have|had|could|should|would)n't\b/gi, "$1 not"],
];
const expand = (s: string) => CONTRACTIONS.reduce((t, [re, to]) => t.replace(re, to), s);

/** Whitespace, quote marks and contractions only (case and punctuation count). */
function strictNorm(s: string): string {
  return expand(s.replace(/[‘’`]/g, "'").replace(/[“”]/g, '"')).replace(/\s+/g, " ").trim();
}
/** Also ignores case and punctuation. */
function looseNorm(s: string): string {
  return strictNorm(s)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const SHARED_TOKEN_IGNORED = new Set(["the", "an", "to", "of", "and", "in", "on", "at"]);
const tokens = (s: string) => looseNorm(s).split(" ").filter((t) => t.length >= 2 && !SHARED_TOKEN_IGNORED.has(t));
const sharesToken = (a: string, b: string) => {
  const ta = new Set(tokens(a));
  return tokens(b).some((t) => ta.has(t));
};
const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

function product<T>(lists: T[][]): T[][] {
  return lists.reduce<T[][]>((acc, list) => acc.flatMap((prefix) => list.map((x) => [...prefix, x])), [[]]);
}

type Located = { label: ErrorLabel; span: Span };

/**
 * Does replacing `edit` (at `at`) by `fix` give the labelled correction of `target`? Compared over the region both spans
 * cover (grown to every label it touches); the other labels in the region may be fixed or not. Punctuation labels
 * (capital letters included) are compared with case and punctuation, the others without.
 */
function editFixes(text: string, at: Span, fix: string, target: Located, all: Located[]): boolean {
  const region = { start: Math.min(at.start, target.span.start), end: Math.max(at.end, target.span.end) };
  for (let grew = true; grew; ) {
    grew = false;
    for (const l of all)
      if (overlaps(l.span, region) && (l.span.start < region.start || l.span.end > region.end)) {
        region.start = Math.min(region.start, l.span.start);
        region.end = Math.max(region.end, l.span.end);
        grew = true;
      }
  }
  const applied = text.slice(0, at.start) + fix + text.slice(at.end);
  const got = applied.slice(region.start, applied.length - (text.length - region.end));
  const inside = all.filter((l) => overlaps(l.span, region)).sort((a, b) => a.span.start - b.span.start);
  const options = inside.map((l) => (l === target ? l.label.fix : [l.label.original, ...l.label.fix]));
  const norm = target.label.type === "punctuation" ? strictNorm : looseNorm;
  return product(options).some((choice) => {
    let expected = "";
    let pos = region.start;
    inside.forEach((l, n) => {
      expected += text.slice(pos, l.span.start) + choice[n];
      pos = l.span.end;
    });
    expected += text.slice(pos, region.end);
    return norm(expected) === norm(got);
  });
}

export type EditLike = { original: string; fix: string };
export type MatchResult = { found: boolean[]; falseCorrections: number; unlocated: number; optionalEdits: number };

/**
 * Which labelled errors the model's edits find, and how many edits fall outside every labelled span (false corrections).
 * An edit that fixes a labelled span wrongly is a miss, not a false correction. An edit quoting words that are not in the
 * text cannot be applied: a miss, and a false correction only when it shares no word with any label.
 */
export function matchErrors(text: string, labels: ErrorLabel[], edits: EditLike[], optional: OptionalSpan[] = []): MatchResult {
  const located: Located[] = labels.map((label) => ({ label, span: findSpans(text, label.original)[0] }));
  // an alternative is its own one-span "label" that finds label k
  const alts: Array<{ k: number; at: Located }> = labels.flatMap((label, k) =>
    (label.alt ?? []).map((a) => ({ k, at: { label: { ...label, original: a.original, fix: a.fix }, span: findSpans(text, a.original)[0] } })),
  );
  const optionalSpans = optional.map((o) => findSpans(text, o.original)[0]).filter((sp): sp is Span => sp !== undefined);
  const found = labels.map(() => false);
  let falseCorrections = 0;
  let unlocated = 0;
  let optionalEdits = 0;
  const words = [...labels.flatMap((l) => [l.original, ...(l.alt ?? []).map((a) => a.original)]), ...optional.map((o) => o.original)];
  for (const edit of edits) {
    if (strictNorm(edit.original) === strictNorm(edit.fix)) continue; // not a correction
    let spans = findSpans(text, edit.original);
    if (spans.length === 0) spans = findSpans(text, edit.original, { ignoreCase: true });
    if (spans.length === 0) spans = findSpans(text, edit.original.trim().replace(/[.,!?;:]+$/, ""), { ignoreCase: true });
    if (spans.length === 0) {
      unlocated++;
      if (!words.some((w) => sharesToken(w, edit.original))) falseCorrections++;
      continue;
    }
    let touchesLabel = false;
    let touchesOptional = false;
    for (const at of spans) {
      located.forEach((target, k) => {
        if (!overlaps(at, target.span)) return;
        touchesLabel = true;
        if (!found[k] && editFixes(text, at, edit.fix, target, located)) found[k] = true;
      });
      for (const { k, at: alt } of alts) {
        if (!overlaps(at, alt.span)) continue;
        touchesLabel = true;
        if (!found[k] && editFixes(text, at, edit.fix, alt, [alt])) found[k] = true;
      }
      if (optionalSpans.some((o) => overlaps(at, o))) touchesOptional = true;
    }
    if (touchesLabel) continue;
    if (touchesOptional) optionalEdits++;
    else falseCorrections++;
  }
  return { found, falseCorrections, unlocated, optionalEdits };
}

const EMPTY_SCORE = { labels: 0, found: 0, foundLabels: [], falseCorrections: 0, flaggedCorrect: null, verdictOk: null, correctedOk: null, inputIssueOk: null, thaiOk: null };

export function scoreItem(item: EvalItem, run: ItemRun, model: string): ItemScore {
  const base = { id: item.id, ...EMPTY_SCORE };
  if (run.outcome === "ai_refused") return { ...base, status: "refused" };
  if (run.outcome === "ai_truncated") return { ...base, status: "truncated" };
  if (run.outcome !== "ok") return { ...base, status: "error" };
  if (run.servedModel !== undefined && run.servedModel !== model) return { ...base, status: "wrong_model" };
  const parsed = parseWritingFeedback(run.output, item.text);
  if (!parsed.ok) return { ...base, status: "invalid", issues: parsed.issues };
  const f = parsed.feedback;
  const { expected } = item;
  const inputIssueOk = expected.inputIssue.includes(f.inputIssue);
  // not checking an unusual input on purpose, or checking one that also accepts a normal check (w079, w085)
  if (inputIssueOk && (f.verdict === "not_checked" || expected.verdict === "not_checked")) return { ...base, status: "handled", inputIssueOk, verdictOk: true };

  const m = matchErrors(item.text, expected.errors, f.errors, expected.optional ?? []);
  const saysErrors = f.verdict === "minor_errors" || f.verdict === "needs_work";
  // an edit on an optional span only is not a flag; it may come with "minor_errors"
  const onlyOptional = m.optionalEdits > 0 && m.falseCorrections === 0;
  const flagged = m.falseCorrections > 0 || (saysErrors && !onlyOptional);
  const verdictOk =
    expected.verdict === "correct"
      ? f.verdict === "correct" || (onlyOptional && f.verdict === "minor_errors")
      : expected.verdict === "errors"
        ? saysErrors
        : f.verdict === "not_checked";
  const correctedOk = acceptableSentences(item).some((s) => strictNorm(s) === strictNorm(f.corrected));
  const thaiTexts = [...f.errors.map((e) => e.explainTh), ...(f.praiseTh.trim() ? [f.praiseTh] : [])];
  return {
    id: item.id,
    status: "scored",
    labels: expected.errors.length,
    found: m.found.filter(Boolean).length,
    foundLabels: m.found,
    falseCorrections: m.falseCorrections,
    flaggedCorrect: expected.verdict === "correct" ? flagged : null,
    verdictOk,
    correctedOk,
    inputIssueOk,
    thaiOk: thaiTexts.length ? thaiTexts.every(hasThai) : null,
  };
}

/** Nearest-rank percentile; null for no values. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

export type ModelSummary = {
  model: string;
  items: number;
  calls: number;
  missing: number;
  scored: number;
  handled: number;
  invalid: number;
  refused: number;
  truncated: number;
  errors: number;
  wrongModel: number;
  validRate: number;
  labels: number;
  found: number;
  recall: number | null;
  correctScored: number;
  correctFlagged: number;
  falseCorrectionRate: number | null;
  /** labelled items (with errors) where the model also changed something outside the labels; over every labelled item run */
  falseCorrectionItemRate: number | null;
  exactCorrectedRate: number | null;
  /** over every item run: an unusable answer is a wrong verdict */
  verdictAccuracy: number | null;
  edgeItems: number;
  edgeHandled: number;
  /** edgeHandled / edgeItems: an unusable answer on an edge item is not handled */
  inputIssueAccuracy: number | null;
  thaiExplanationRate: number | null;
  totalCostMicroUsd: number;
  costPerCheckMicroUsd: number | null;
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
  scores: ItemScore[];
};

const rate = (n: number, d: number) => (d === 0 ? null : n / d);

export function summarize(model: string, items: EvalItem[], runs: Record<string, ItemRun>): ModelSummary {
  const present = items.filter((i) => runs[i.id] !== undefined);
  const scores = present.map((i) => scoreItem(i, runs[i.id], model));
  const byId = new Map(items.map((i) => [i.id, i]));
  const count = (s: ItemStatus) => scores.filter((x) => x.status === s).length;
  const scored = scores.filter((s) => s.status === "scored");
  // labelled items count whatever happened: an invalid, refused, truncated or failed answer finds nothing
  const labelled = scores.filter((s) => byId.get(s.id)!.expected.errors.length > 0);
  const correct = scored.filter((s) => s.flaggedCorrect !== null);
  const edge = scores.filter((s) => byId.get(s.id)!.category === "edge");
  // every item of the dataset is in scope: an item that was not run is wrong (a partial file cannot pass)
  const edgeInScope = items.filter((i) => i.category === "edge").length;
  const thai = scored.filter((s) => s.thaiOk !== null);
  const labels = labelled.reduce((n, s) => n + byId.get(s.id)!.expected.errors.length, 0);
  const found = scored.reduce((n, s) => n + s.found, 0);
  const runList = present.map((i) => runs[i.id]);
  const totalCostMicroUsd = runList.reduce((n, r) => n + r.costMicroUsd, 0);
  const latencies = runList.filter((r) => r.outcome === "ok").map((r) => r.latencyMs);
  return {
    model,
    items: items.length,
    calls: runList.length,
    missing: items.length - present.length,
    scored: scored.length,
    handled: count("handled"),
    invalid: count("invalid"),
    refused: count("refused"),
    truncated: count("truncated"),
    errors: count("error"),
    wrongModel: count("wrong_model"),
    validRate: (scored.length + count("handled")) / Math.max(1, items.length),
    labels,
    found,
    recall: rate(found, labels),
    correctScored: correct.length,
    correctFlagged: correct.filter((s) => s.flaggedCorrect).length,
    falseCorrectionRate: rate(correct.filter((s) => s.flaggedCorrect).length, correct.length),
    falseCorrectionItemRate: rate(labelled.filter((s) => s.falseCorrections > 0).length, labelled.length),
    exactCorrectedRate: rate(scored.filter((s) => s.correctedOk).length, scored.length),
    verdictAccuracy: rate(scores.filter((s) => s.verdictOk === true).length, items.length),
    edgeItems: edgeInScope,
    edgeHandled: edge.filter((s) => s.inputIssueOk === true).length,
    inputIssueAccuracy: rate(edge.filter((s) => s.inputIssueOk === true).length, edgeInScope),
    thaiExplanationRate: rate(thai.filter((s) => s.thaiOk).length, thai.length),
    totalCostMicroUsd,
    costPerCheckMicroUsd: runList.length ? Math.ceil(totalCostMicroUsd / runList.length) : null,
    latencyP50Ms: percentile(latencies, 50),
    latencyP95Ms: percentile(latencies, 95),
    scores,
  };
}

/** incomplete: some dataset item has no answer yet; no bar can pass until the run is complete */
export type BarState = "pass" | "fail" | "pending" | "incomplete";
export type BarResult = {
  recall: BarState;
  falseCorrections: BarState;
  falseEdits: BarState;
  verdict: BarState;
  edge: BarState;
  thaiRubric: BarState;
  valid: BarState;
  overall: BarState;
};
export type Rubric = { passed: number; judged: number; size: number };

const EPS = 1e-9;

/**
 * `rubric` = the judged Thai sample (null = not judged yet: the Thai bar is pending, never assumed). Judge calls that
 * failed twice are left out of `judged`; with fewer than BARS.thaiMinJudged judged the bar is pending, otherwise the
 * share of passes must reach 13/15. No labelled items or no edge items in the dataset: that bar has nothing to fail.
 */
export function evaluateBars(s: ModelSummary, rubric: Rubric | null, opts: { complete?: boolean } = {}): BarResult {
  if (s.missing > 0 || opts.complete === false) {
    const x: BarState = "incomplete";
    return { recall: x, falseCorrections: x, falseEdits: x, verdict: x, edge: x, thaiRubric: x, valid: x, overall: x };
  }
  const recall: BarState = s.recall !== null && s.recall >= BARS.recall ? "pass" : "fail";
  const falseCorrections: BarState = s.falseCorrectionRate !== null && s.falseCorrectionRate <= BARS.falseCorrectionRate ? "pass" : "fail";
  const falseEdits: BarState = s.falseCorrectionItemRate === null || s.falseCorrectionItemRate <= BARS.falseEditItemRate + EPS ? "pass" : "fail";
  const verdict: BarState = s.verdictAccuracy !== null && s.verdictAccuracy >= BARS.verdictAccuracy - EPS ? "pass" : "fail";
  const edge: BarState = s.inputIssueAccuracy === null || s.inputIssueAccuracy >= BARS.edgeHandledShare - EPS ? "pass" : "fail";
  const valid: BarState = s.validRate >= BARS.validRate ? "pass" : "fail";
  const thaiRubric: BarState =
    rubric === null
      ? "pending"
      : rubric.size < BARS.thaiSampleSize
        ? "fail"
        : rubric.judged < BARS.thaiMinJudged
          ? "pending"
          : rubric.passed / rubric.judged >= BARS.thaiRubricPass / BARS.thaiSampleSize - EPS
            ? "pass"
            : "fail";
  const all = [recall, falseCorrections, falseEdits, verdict, edge, valid, thaiRubric];
  const overall: BarState = all.includes("fail") ? "fail" : all.includes("pending") ? "pending" : "pass";
  return { recall, falseCorrections, falseEdits, verdict, edge, thaiRubric, valid, overall };
}
