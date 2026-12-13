// The answer of the AI writing check (docs/plans/ai-plan.md 3.4). SERVER ONLY. Shared by the eval (PR 4) and the
// writing-feedback handler (PR 5).
// Two forms of the same contract:
// - WRITING_FEEDBACK_FORMAT: the JSON schema sent as `output_config.format`. Structured outputs reject length, count and
//   number constraints (claude-api skill, shared/tool-use-concepts.md "JSON Schema Limitations"), so it has none, every
//   object has additionalProperties false and every property is required. Property order is the order the model writes:
//   the errors first, then the corrected text and the verdict that follow from them.
// - writingFeedbackSchema (zod) + parseWritingFeedback: the server re-checks everything, limits included, plus the
//   consistency rules of the plan ("correct" has no errors and corrected = the learner's text; at most 5 errors).
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

/** The plan's error types (3.4). Capital letters count as `punctuation` (mechanics). */
export const WRITING_ERROR_TYPES = ["grammar", "spelling", "word_choice", "word_order", "punctuation", "missing_word", "extra_word"] as const;
/** The plan's verdicts, plus `not_checked` (PR 4): the text was empty, not English or inappropriate. */
export const WRITING_VERDICTS = ["correct", "minor_errors", "needs_work", "not_checked"] as const;
/** What kind of input it was (PR 4). `off_topic` English is still checked; the three others are not. */
export const INPUT_ISSUES = ["none", "empty", "not_english", "off_topic", "inappropriate"] as const;
export const NOT_CHECKED_ISSUES = ["empty", "not_english", "inappropriate"] as const;
export const MAX_WRITING_ERRORS = 5;

export type WritingErrorType = (typeof WRITING_ERROR_TYPES)[number];
export type WritingVerdict = (typeof WRITING_VERDICTS)[number];
export type InputIssue = (typeof INPUT_ISSUES)[number];

export const writingErrorSchema = z
  .object({
    original: z.string().min(1).max(300),
    fix: z.string().max(300),
    type: z.enum(WRITING_ERROR_TYPES),
    explainTh: z.string().min(1).max(500),
  })
  .strict();

export const writingFeedbackSchema = z
  .object({
    inputIssue: z.enum(INPUT_ISSUES),
    errors: z.array(writingErrorSchema).max(MAX_WRITING_ERRORS),
    corrected: z.string().max(3000),
    verdict: z.enum(WRITING_VERDICTS),
    praiseTh: z.string().max(300),
  })
  .strict();

export type WritingError = z.infer<typeof writingErrorSchema>;
export type WritingFeedback = z.infer<typeof writingFeedbackSchema>;

const str = (description: string) => ({ type: "string", description });

export const WRITING_FEEDBACK_FORMAT: Anthropic.JSONOutputFormat = {
  type: "json_schema",
  schema: {
    type: "object",
    properties: {
      inputIssue: { type: "string", enum: [...INPUT_ISSUES], description: "what kind of input this is; usually none" },
      errors: {
        type: "array",
        description: "the real errors, at most 5, in the order they appear; empty when there is none",
        items: {
          type: "object",
          properties: {
            original: str("the wrong words, copied exactly from learnerText"),
            fix: str("the corrected words that replace original"),
            type: { type: "string", enum: [...WRITING_ERROR_TYPES] },
            explainTh: str("one or two short sentences in simple Thai"),
          },
          required: ["original", "fix", "type", "explainTh"],
          additionalProperties: false,
        },
      },
      corrected: str("learnerText with every listed error fixed and nothing else changed"),
      verdict: { type: "string", enum: [...WRITING_VERDICTS] },
      praiseTh: str("one short warm sentence in simple Thai; empty when not_checked"),
    },
    required: ["inputIssue", "errors", "corrected", "verdict", "praiseTh"],
    additionalProperties: false,
  },
};

/** Thai script (U+0E00 to U+0E7F). */
export function hasThai(text: string): boolean {
  return /[฀-๿]/.test(text);
}

const sameText = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
/** whitespace collapsed, case folded: for "does this original occur in the learner's text" */
const loose = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export type ParsedFeedback = { ok: true; feedback: WritingFeedback } | { ok: false; issues: string[] };

/** zod, then the consistency rules. Any failure means the answer is not shown (and counts as invalid in the eval). */
export function parseWritingFeedback(raw: unknown, learnerText: string): ParsedFeedback {
  const parsed = writingFeedbackSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, issues: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
  const f = parsed.data;
  const issues: string[] = [];
  const notChecked = (NOT_CHECKED_ISSUES as readonly string[]).includes(f.inputIssue);
  if (f.verdict === "correct") {
    if (f.errors.length > 0) issues.push("verdict correct must have no errors");
    if (!sameText(f.corrected, learnerText)) issues.push("verdict correct must have corrected = the learner's text");
  }
  if ((f.verdict === "minor_errors" || f.verdict === "needs_work") && f.errors.length === 0) issues.push(`verdict ${f.verdict} needs at least one error`);
  if (f.verdict === "not_checked") {
    if (!notChecked) issues.push(`verdict not_checked needs inputIssue ${NOT_CHECKED_ISSUES.join(" | ")}`);
    if (f.errors.length > 0) issues.push("verdict not_checked must have no errors");
    // nothing was checked, so nothing may be rewritten (PR 5 review)
    if (f.corrected.trim() !== "" && !sameText(f.corrected, learnerText)) issues.push("verdict not_checked must have corrected empty or = the learner's text");
  } else if (notChecked) issues.push(`inputIssue ${f.inputIssue} must have verdict not_checked`);
  const haystack = loose(learnerText);
  f.errors.forEach((e, n) => {
    if (sameText(e.original, e.fix)) issues.push(`errors.${n}: fix is the same as original`);
    // an error must point at words the learner wrote (PR 5 review): an invented original is not shown
    if (!haystack.includes(loose(e.original))) issues.push(`errors.${n}: original is not in the learner's text`);
    if (!hasThai(e.explainTh)) issues.push(`errors.${n}: explainTh must be Thai`);
  });
  if (f.praiseTh.trim() !== "" && !hasThai(f.praiseTh)) issues.push("praiseTh must be Thai when not empty");
  return issues.length ? { ok: false, issues } : { ok: true, feedback: f };
}
