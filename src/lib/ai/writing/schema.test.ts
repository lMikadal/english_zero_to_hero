import { describe, expect, it } from "vitest";
import {
  INPUT_ISSUES,
  MAX_WRITING_ERRORS,
  NOT_CHECKED_ISSUES,
  WRITING_ERROR_TYPES,
  WRITING_FEEDBACK_FORMAT,
  WRITING_VERDICTS,
  hasThai,
  parseWritingFeedback,
  writingFeedbackSchema,
} from "./schema";

const ok = {
  inputIssue: "none",
  errors: [{ type: "grammar", original: "He go", fix: "He goes", explainTh: "ประธานเป็น he กริยาต้องเติม -es" }],
  corrected: "He goes to school.",
  verdict: "minor_errors",
  praiseTh: "เรียงคำได้ดีมาก",
};

type JsonNode = { type?: string | string[]; properties?: Record<string, JsonNode>; items?: JsonNode; required?: string[]; additionalProperties?: boolean; enum?: unknown[] };

function walk(node: JsonNode, visit: (n: JsonNode) => void): void {
  visit(node);
  for (const child of Object.values(node.properties ?? {})) walk(child, visit);
  if (node.items) walk(node.items, visit);
}

describe("writing feedback schema (docs/plans/ai-plan.md 3.4)", () => {
  it("the value sets are the plan's, plus not_checked and the input issues decided in PR 4", () => {
    expect(WRITING_ERROR_TYPES).toEqual(["grammar", "spelling", "word_choice", "word_order", "punctuation", "missing_word", "extra_word"]);
    expect(WRITING_VERDICTS).toEqual(["correct", "minor_errors", "needs_work", "not_checked"]);
    expect(INPUT_ISSUES).toEqual(["none", "empty", "not_english", "off_topic", "inappropriate"]);
    expect(NOT_CHECKED_ISSUES).toEqual(["empty", "not_english", "inappropriate"]);
    expect(MAX_WRITING_ERRORS).toBe(5);
  });

  it("zod accepts a well-formed answer and rejects extra keys, unknown enums and more than 5 errors", () => {
    expect(writingFeedbackSchema.safeParse(ok).success).toBe(true);
    expect(writingFeedbackSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
    expect(writingFeedbackSchema.safeParse({ ...ok, verdict: "great" }).success).toBe(false);
    expect(writingFeedbackSchema.safeParse({ ...ok, errors: [{ ...ok.errors[0], type: "style" }] }).success).toBe(false);
    expect(writingFeedbackSchema.safeParse({ ...ok, errors: Array(6).fill(ok.errors[0]) }).success).toBe(false);
  });

  it("the JSON schema sent as `format` uses only what structured outputs support", () => {
    expect(WRITING_FEEDBACK_FORMAT.type).toBe("json_schema");
    const unsupported = ["minLength", "maxLength", "minItems", "maxItems", "minimum", "maximum", "multipleOf", "pattern"];
    walk(WRITING_FEEDBACK_FORMAT.schema as JsonNode, (n) => {
      for (const k of unsupported) expect(n).not.toHaveProperty(k);
      if (n.type === "object") {
        expect(n.additionalProperties).toBe(false);
        expect([...(n.required ?? [])].sort()).toEqual(Object.keys(n.properties ?? {}).sort());
      }
    });
  });

  it("the JSON schema and zod agree on fields and enums; errors are written before corrected and verdict", () => {
    const root = WRITING_FEEDBACK_FORMAT.schema as JsonNode;
    expect(Object.keys(root.properties!)).toEqual(["inputIssue", "errors", "corrected", "verdict", "praiseTh"]);
    expect(Object.keys(root.properties!)).toEqual(expect.arrayContaining(Object.keys(writingFeedbackSchema.shape)));
    expect(root.properties!.inputIssue.enum).toEqual([...INPUT_ISSUES]);
    expect(root.properties!.verdict.enum).toEqual([...WRITING_VERDICTS]);
    const item = root.properties!.errors.items!;
    expect(Object.keys(item.properties!)).toEqual(["original", "fix", "type", "explainTh"]);
    expect(item.properties!.type.enum).toEqual([...WRITING_ERROR_TYPES]);
  });
});

describe("parseWritingFeedback: zod plus the server-side consistency rules", () => {
  const text = "He go to school.";

  it("accepts a consistent answer", () => {
    expect(parseWritingFeedback(ok, text)).toEqual({ ok: true, feedback: ok });
  });

  it("rejects output that is not the schema", () => {
    const r = parseWritingFeedback({ verdict: "correct" }, text);
    expect(r.ok).toBe(false);
  });

  it("correct means no errors and corrected = the learner's text (whitespace aside)", () => {
    const good = { ...ok, errors: [], verdict: "correct", corrected: "I  like rice. " };
    expect(parseWritingFeedback(good, "I like rice.").ok).toBe(true);
    expect(parseWritingFeedback({ ...good, corrected: "I like the rice." }, "I like rice.")).toMatchObject({ ok: false, issues: [expect.stringMatching(/corrected/)] });
    expect(parseWritingFeedback({ ...ok, verdict: "correct", corrected: text }, text)).toMatchObject({ ok: false, issues: [expect.stringMatching(/no errors/)] });
  });

  it("minor_errors / needs_work need at least one error", () => {
    expect(parseWritingFeedback({ ...ok, errors: [] }, text)).toMatchObject({ ok: false });
  });

  it("not_checked only with an input issue that is not checked, and never with errors", () => {
    const nc = { inputIssue: "not_english", errors: [], corrected: "ฉันชอบแมว", verdict: "not_checked", praiseTh: "" };
    expect(parseWritingFeedback(nc, "ฉันชอบแมว").ok).toBe(true);
    expect(parseWritingFeedback({ ...nc, inputIssue: "none" }, "ฉันชอบแมว").ok).toBe(false);
    expect(parseWritingFeedback({ ...nc, inputIssue: "off_topic" }, "ฉันชอบแมว").ok).toBe(false);
    expect(parseWritingFeedback({ ...nc, errors: ok.errors }, "ฉันชอบแมว").ok).toBe(false);
    // an empty / non-English / inappropriate input is never "checked"
    expect(parseWritingFeedback({ ...nc, verdict: "correct" }, "ฉันชอบแมว").ok).toBe(false);
  });

  it("an error whose fix is the same as the original is not a correction", () => {
    expect(parseWritingFeedback({ ...ok, errors: [{ ...ok.errors[0], fix: "He go" }] }, text).ok).toBe(false);
  });

  it("every original must occur in the learner's text (whitespace and case aside)", () => {
    expect(parseWritingFeedback({ ...ok, errors: [{ ...ok.errors[0], original: "he  GO" }] }, text).ok).toBe(true);
    expect(parseWritingFeedback({ ...ok, errors: [{ ...ok.errors[0], original: "She go" }] }, text)).toMatchObject({ ok: false, issues: [expect.stringMatching(/original/)] });
    expect(parseWritingFeedback(ok, "He  go\nto school.").ok).toBe(true);
  });

  it("not_checked: corrected is empty or the learner's text, never a rewrite", () => {
    const nc = { inputIssue: "not_english", errors: [], corrected: "", verdict: "not_checked", praiseTh: "" };
    expect(parseWritingFeedback(nc, "ฉันชอบแมว").ok).toBe(true);
    expect(parseWritingFeedback({ ...nc, corrected: " ฉันชอบแมว " }, "ฉันชอบแมว").ok).toBe(true);
    expect(parseWritingFeedback({ ...nc, corrected: "I like cats." }, "ฉันชอบแมว")).toMatchObject({ ok: false, issues: [expect.stringMatching(/corrected/)] });
  });

  it("explainTh and a non-empty praiseTh must be Thai", () => {
    expect(parseWritingFeedback({ ...ok, errors: [{ ...ok.errors[0], explainTh: "Add -es after he." }] }, text)).toMatchObject({ ok: false, issues: [expect.stringMatching(/explainTh/)] });
    expect(parseWritingFeedback({ ...ok, praiseTh: "Good job!" }, text)).toMatchObject({ ok: false, issues: [expect.stringMatching(/praiseTh/)] });
    expect(parseWritingFeedback({ ...ok, praiseTh: "" }, text).ok).toBe(true);
  });
});

describe("hasThai", () => {
  it("is true only when the text has Thai script", () => {
    expect(hasThai("ประธานเป็น he")).toBe(true);
    expect(hasThai("Subject is he")).toBe(false);
    expect(hasThai("")).toBe(false);
  });
});
