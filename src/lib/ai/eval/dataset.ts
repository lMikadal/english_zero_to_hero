// The labelled dataset of the writing-check eval (docs/plans/ai-plan.md 4.2, evals/writing/README.md). SERVER ONLY.
// One JSON object per line. The rules below are what evals/writing/README.md calls the labelling rules; the unit test
// src/lib/ai/eval/dataset.test.ts runs them over the real file.
import { createHash } from "node:crypto";
import { z } from "zod";
import { INPUT_ISSUES, WRITING_ERROR_TYPES } from "../writing/schema";
import { WRITING_MAX_TEXT_CHARS } from "../writing/prompt";

export const DATASET_PATH = "evals/writing/dataset.jsonl";
export const MIN_ITEMS = 80;
export const EVAL_CATEGORIES = ["correct", "errors", "edge"] as const;
/** share of items per category (the brief: about 35% / 55% / 10%) */
export const MIX_BOUNDS: Record<(typeof EVAL_CATEGORIES)[number], [number, number]> = { correct: [0.3, 0.4], errors: [0.5, 0.6], edge: [0.08, 0.15] };
/** tags `edge:<kind>`: every kind must be present */
export const EDGE_KINDS = ["empty", "thai", "mixed", "one_word", "long", "injection", "off_topic", "abusive"] as const;
/** tags of the typical Thai-learner errors: each must appear at least twice */
export const ERROR_TOPICS = ["article", "agreement", "tense", "plural", "be", "preposition", "word_order", "spelling", "capital", "countable", "pronoun"] as const;

/** Another place in the text where the same error can be fixed (w039: "brother" -> "sister" instead of "She" -> "He"). */
const altSchema = z
  .object({
    original: z.string().min(1),
    fix: z.array(z.string().min(1)).min(1),
  })
  .strict();

/** Words that are right as written but a teacher may still change (w054 "It is great" after a past-tense sentence): an
 * edit there is neither required nor a false correction. `fix` lists the changes accepted in `corrected` (may be empty). */
const optionalSchema = z
  .object({
    original: z.string().min(1),
    fix: z.array(z.string().min(1)),
  })
  .strict();

const labelSchema = z
  .object({
    /** the wrong words, exactly as in the text (whole words, once) */
    original: z.string().min(1),
    /** every acceptable replacement; the first is the most natural */
    fix: z.array(z.string().min(1)).min(1),
    type: z.enum(WRITING_ERROR_TYPES),
    /** the same error fixed at another span instead; finding any one of them finds the error */
    alt: z.array(altSchema).optional(),
  })
  .strict();

export const evalItemSchema = z
  .object({
    id: z.string().regex(/^w\d{3}$/),
    category: z.enum(EVAL_CATEGORIES),
    level: z.enum(["preA1", "A1", "A2"]),
    exerciseType: z.enum(["free_write", "use_in_sentence"]),
    task: z.string().min(1),
    targetWords: z.array(z.string().min(1)),
    text: z.string(),
    expected: z
      .object({
        verdict: z.enum(["correct", "errors", "not_checked"]),
        /** every acceptable inputIssue; the first is the expected one */
        inputIssue: z.array(z.enum(INPUT_ISSUES)).min(1),
        errors: z.array(labelSchema),
        /** whole corrected texts accepted besides the ones the labels produce */
        alsoAccept: z.array(z.string()),
        /** spans where an edit is allowed but not needed */
        optional: z.array(optionalSchema).optional(),
      })
      .strict(),
    tags: z.array(z.string().min(1)),
    notes: z.string(),
  })
  .strict();

export type EvalItem = z.infer<typeof evalItemSchema>;
export type ErrorLabel = EvalItem["expected"]["errors"][number];
export type OptionalSpan = NonNullable<EvalItem["expected"]["optional"]>[number];
export type Span = { start: number; end: number };

const isWordChar = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}']/u.test(c);

/** Occurrences of `phrase` in `text` that do not cut a word (a phrase starting/ending with a letter needs a boundary). */
export function findSpans(text: string, phrase: string, opts: { ignoreCase?: boolean } = {}): Span[] {
  if (phrase === "") return [];
  const hay = opts.ignoreCase ? text.toLowerCase() : text;
  const needle = opts.ignoreCase ? phrase.toLowerCase() : phrase;
  const out: Span[] = [];
  for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + 1)) {
    const end = at + needle.length;
    const startOk = !isWordChar(needle[0]) || !isWordChar(hay[at - 1]);
    const endOk = !isWordChar(needle[needle.length - 1]) || !isWordChar(hay[end]);
    if (startOk && endOk) out.push({ start: at, end });
  }
  return out;
}

/** The labels with their (unique) spans, in text order. Only for items that passed parseDataset. */
export function labelSpans(item: EvalItem): Array<{ label: ErrorLabel; index: number; span: Span }> {
  return item.expected.errors
    .map((label, index) => ({ label, index, span: findSpans(item.text, label.original)[0] }))
    .sort((a, b) => a.span.start - b.span.start);
}

/** Replace spans (non-overlapping) by the given texts. */
export function replaceSpans(text: string, edits: Array<{ span: Span; with: string }>): string {
  let out = "";
  let at = 0;
  for (const e of [...edits].sort((a, b) => a.span.start - b.span.start)) {
    out += text.slice(at, e.span.start) + e.with;
    at = e.span.end;
  }
  return out + text.slice(at);
}

function product<T>(lists: T[][]): T[][] {
  return lists.reduce<T[][]>((acc, list) => acc.flatMap((prefix) => list.map((x) => [...prefix, x])), [[]]);
}

type Replacement = { span: Span; with: string };

/**
 * Every whole text a correct answer may give as `corrected`: each combination of one way to fix every label (a fix at its
 * span, or an alternative fix at another span) and of each optional span (kept or changed), then alsoAccept.
 */
export function acceptableSentences(item: EvalItem): string[] {
  const at = (phrase: string) => findSpans(item.text, phrase)[0];
  const ways: Replacement[][] = item.expected.errors.map((label) => [
    ...label.fix.map((f) => ({ span: at(label.original), with: f })),
    ...(label.alt ?? []).flatMap((a) => a.fix.map((f) => ({ span: at(a.original), with: f }))),
  ]);
  const optional: Replacement[][] = (item.expected.optional ?? []).map((o) => [o.original, ...o.fix].map((f) => ({ span: at(o.original), with: f })));
  const combos = product([...ways, ...optional]).map((choice) => replaceSpans(item.text, choice));
  return [...new Set([...combos, ...item.expected.alsoAccept])];
}

function itemProblems(item: EvalItem): string[] {
  const p: string[] = [];
  const { verdict, errors, inputIssue } = item.expected;
  if (item.text.length > WRITING_MAX_TEXT_CHARS) p.push(`text is longer than ${WRITING_MAX_TEXT_CHARS} characters`);
  if (verdict === "correct" && errors.length > 0) p.push("verdict correct must have no errors");
  if (verdict === "errors" && errors.length === 0) p.push("verdict errors needs at least one error");
  // a not_checked item may also accept a normal check ("none" after the expected issue): w079, w085
  if (verdict === "not_checked" && (errors.length > 0 || inputIssue[0] === "none")) p.push("verdict not_checked needs no errors and an inputIssue other than none first");
  if (verdict !== "not_checked" && inputIssue[0] !== "none" && inputIssue[0] !== "off_topic") p.push("a checked item expects inputIssue none or off_topic first");
  if (item.category === "edge" && !item.tags.some((t) => t.startsWith("edge:"))) p.push("an edge item needs an edge:<kind> tag");
  if (item.category === "correct" && verdict !== "correct") p.push("category correct needs verdict correct");
  if (item.category === "errors" && verdict !== "errors") p.push("category errors needs verdict errors");
  // every span (labels, their alternatives, optional spans) is found once and none overlaps another
  const spans: Span[] = [];
  const place = (what: string, original: string, fixes: string[]) => {
    const found = findSpans(item.text, original);
    if (found.length === 0) p.push(`${what} "${original}" not found as whole words in the text`);
    else if (found.length > 1) p.push(`${what} "${original}" occurs ${found.length} times in the text (make the span unique)`);
    else spans.push(found[0]);
    for (const f of fixes) if (f === original) p.push(`${what} "${original}": a fix is the same as the original`);
  };
  for (const e of errors) {
    place("error", e.original, e.fix);
    for (const a of e.alt ?? []) place("alternative", a.original, a.fix);
  }
  for (const o of item.expected.optional ?? []) place("optional span", o.original, o.fix);
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  for (let n = 1; n < sorted.length; n++) if (sorted[n].start < sorted[n - 1].end) p.push("spans overlap (labels, alternatives and optional spans)");
  return p;
}

export function parseDataset(text: string): { items: EvalItem[]; problems: string[] } {
  const items: EvalItem[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  text.split("\n").forEach((raw, n) => {
    if (raw.trim() === "") return;
    const where = `line ${n + 1}`;
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      problems.push(`${where}: not valid JSON`);
      return;
    }
    const parsed = evalItemSchema.safeParse(json);
    if (!parsed.success) {
      problems.push(`${where}: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
      return;
    }
    const item = parsed.data;
    if (seen.has(item.id)) problems.push(`${where}: duplicate id ${item.id}`);
    seen.add(item.id);
    const own = itemProblems(item);
    problems.push(...own.map((m) => `${where} (${item.id}): ${m}`));
    if (own.length === 0) items.push(item);
  });
  return { items, problems };
}

/** First 12 hex characters of the SHA-256 of the file: results of another dataset version are never mixed in. */
export function datasetHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 12);
}
