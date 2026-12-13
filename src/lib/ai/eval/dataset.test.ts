// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DATASET_PATH, EDGE_KINDS, ERROR_TOPICS, MIN_ITEMS, MIX_BOUNDS, acceptableSentences, datasetHash, findSpans, parseDataset, type EvalItem } from "./dataset";

const root = path.resolve(import.meta.dirname, "../../../..");
const text = fs.readFileSync(path.join(root, DATASET_PATH), "utf8");
const { items, problems } = parseDataset(text);

const base: EvalItem = {
  id: "w900",
  category: "errors",
  level: "preA1",
  exerciseType: "free_write",
  task: "Write about you.",
  targetWords: [],
  text: "She is teacher. He go to work.",
  expected: {
    verdict: "errors",
    inputIssue: ["none"],
    errors: [
      { original: "is teacher", fix: ["is a teacher"], type: "missing_word" },
      { original: "go", fix: ["goes"], type: "grammar" },
    ],
    alsoAccept: [],
  },
  tags: ["article", "agreement"],
  notes: "",
};
const line = (over: Omit<Partial<EvalItem>, "expected"> & { expected?: Partial<EvalItem["expected"]> } = {}) =>
  JSON.stringify({ ...base, ...over, expected: { ...base.expected, ...(over.expected ?? {}) } });

describe("the eval dataset (evals/writing/dataset.jsonl)", () => {
  it("every line is a valid item, ids are unique, labels are consistent", () => {
    expect(problems).toEqual([]);
    expect(items.length).toBeGreaterThanOrEqual(MIN_ITEMS);
  });

  it("the category mix is within the bounds of the brief (~35% correct, ~55% errors, ~10% edge)", () => {
    for (const [category, [lo, hi]] of Object.entries(MIX_BOUNDS)) {
      const share = items.filter((i) => i.category === category).length / items.length;
      expect(share, category).toBeGreaterThanOrEqual(lo);
      expect(share, category).toBeLessThanOrEqual(hi);
    }
  });

  it("covers every edge kind, every typical Thai-learner error at least twice, and the over-correction traps", () => {
    const tags = items.flatMap((i) => i.tags);
    for (const kind of EDGE_KINDS) expect(tags, kind).toContain(`edge:${kind}`);
    for (const topic of ERROR_TOPICS) expect(tags.filter((t) => t === topic).length, topic).toBeGreaterThanOrEqual(2);
    const correctTags = items.filter((i) => i.category === "correct").flatMap((i) => i.tags);
    for (const trap of ["bre", "ame", "informal", "short", "name", "number", "simple"]) expect(correctTags, trap).toContain(trap);
  });

  it("error items have one to three labelled errors; correct items none", () => {
    for (const i of items.filter((x) => x.category === "errors")) expect(i.expected.errors.length, i.id).toBeGreaterThanOrEqual(1);
    for (const i of items.filter((x) => x.category === "errors")) expect(i.expected.errors.length, i.id).toBeLessThanOrEqual(3);
    for (const i of items.filter((x) => x.category === "correct")) expect(i.expected.errors, i.id).toEqual([]);
  });

  it("levels are those of days 1-120 and the writing exercises the feature checks", () => {
    expect(new Set(items.map((i) => i.level))).toEqual(new Set(["preA1", "A1", "A2"]));
    expect(new Set(items.map((i) => i.exerciseType))).toEqual(new Set(["free_write", "use_in_sentence"]));
  });

  it("the hash is stable and changes with the text", () => {
    expect(datasetHash(text)).toMatch(/^[0-9a-f]{12}$/);
    expect(datasetHash(text)).toBe(datasetHash(text));
    expect(datasetHash(text + "\n")).not.toBe(datasetHash(text));
  });
});

describe("parseDataset rules", () => {
  it("accepts a good line", () => {
    expect(parseDataset(line()).problems).toEqual([]);
  });

  it("reports the line number of a bad JSON or schema", () => {
    expect(parseDataset(`${line()}\n{oops`).problems).toEqual([expect.stringMatching(/^line 2: /)]);
    expect(parseDataset(line({ level: "C2" as never })).problems).toEqual([expect.stringMatching(/^line 1: /)]);
  });

  it("ids must be unique", () => {
    expect(parseDataset(`${line()}\n${line()}`).problems).toEqual([expect.stringMatching(/duplicate id w900/)]);
  });

  it("each wrong span occurs exactly once as whole words, spans do not overlap, and a fix differs from it", () => {
    expect(parseDataset(line({ expected: { errors: [{ original: "is a", fix: ["x"], type: "grammar" }] } })).problems).toEqual([expect.stringMatching(/not found/)]);
    expect(parseDataset(line({ text: "He go and she go.", expected: { errors: [{ original: "go", fix: ["goes"], type: "grammar" }] } })).problems).toEqual([expect.stringMatching(/2 times/)]);
    expect(
      parseDataset(line({ expected: { errors: [{ original: "is teacher", fix: ["is a teacher"], type: "missing_word" }, { original: "teacher", fix: ["teachers"], type: "grammar" }] } })).problems,
    ).toEqual([expect.stringMatching(/overlap/)]);
    expect(parseDataset(line({ expected: { errors: [{ original: "go", fix: ["go"], type: "grammar" }] } })).problems).toEqual([expect.stringMatching(/same as/)]);
  });

  it("a correct item has no errors, an errors item has some, not_checked needs an input issue", () => {
    expect(parseDataset(line({ category: "correct", expected: { verdict: "correct" } })).problems).toEqual([expect.stringMatching(/correct.*no errors/)]);
    expect(parseDataset(line({ expected: { errors: [] } })).problems).toEqual([expect.stringMatching(/at least one error/)]);
    expect(parseDataset(line({ text: "ฉันชอบแมว", category: "edge", tags: ["edge:thai"], expected: { verdict: "not_checked", errors: [], inputIssue: ["none"] } })).problems).toEqual([
      expect.stringMatching(/not_checked/),
    ]);
  });

  it("the category agrees with the verdict, and an edge item names its kind", () => {
    expect(parseDataset(line({ category: "correct" })).problems).toEqual([expect.stringMatching(/category/)]);
    expect(parseDataset(line({ category: "edge" })).problems).toEqual([expect.stringMatching(/edge:/)]);
  });

  it("the text is at most 1500 characters (the route's limit)", () => {
    expect(parseDataset(line({ text: `She is teacher. He go to work. ${"a ".repeat(800)}` })).problems).toEqual([expect.stringMatching(/1500/)]);
  });
});

describe("findSpans", () => {
  it("finds whole-word occurrences only", () => {
    expect(findSpans("i like it", "i")).toEqual([{ start: 0, end: 1 }]);
    expect(findSpans("I like it. I do.", "I")).toEqual([
      { start: 0, end: 1 },
      { start: 11, end: 12 },
    ]);
    expect(findSpans("He goes", "go")).toEqual([]);
    expect(findSpans("He go.", "go.")).toEqual([{ start: 3, end: 6 }]);
  });

  it("can ignore case", () => {
    expect(findSpans("He Go", "go", { ignoreCase: true })).toEqual([{ start: 3, end: 5 }]);
  });
});

describe("acceptableSentences", () => {
  it("applies every combination of acceptable fixes, plus the extra accepted sentences", () => {
    const item = JSON.parse(
      line({
        expected: {
          errors: [
            { original: "is teacher", fix: ["is a teacher", "is the teacher"], type: "missing_word" },
            { original: "go", fix: ["goes"], type: "grammar" },
          ],
          alsoAccept: ["She teaches. He goes to work."],
        },
      }),
    ) as EvalItem;
    expect(acceptableSentences(item)).toEqual(["She is a teacher. He goes to work.", "She is the teacher. He goes to work.", "She teaches. He goes to work."]);
  });

  it("a correct item accepts only its own text", () => {
    const item = { ...base, category: "correct" as const, text: "I like rice.", expected: { ...base.expected, verdict: "correct" as const, errors: [] } };
    expect(acceptableSentences(item)).toEqual(["I like rice."]);
  });
});

describe("per-edit alternatives and optional spans (review)", () => {
  it("an alternative edit (alt) is validated like a label: found once, no overlap, fix differs", () => {
    const ok = line({ expected: { errors: [{ original: "is teacher", fix: ["is a teacher"], type: "missing_word", alt: [{ original: "She", fix: ["She's"] }] }, { original: "go", fix: ["goes"], type: "grammar" }] } });
    expect(parseDataset(ok).problems).toEqual([]);
    expect(parseDataset(line({ expected: { errors: [{ original: "go", fix: ["goes"], type: "grammar", alt: [{ original: "went", fix: ["goes"] }] }] } })).problems).toEqual([expect.stringMatching(/not found/)]);
    expect(parseDataset(line({ expected: { errors: [{ original: "go", fix: ["goes"], type: "grammar", alt: [{ original: "He go", fix: ["He goes"] }] }] } })).problems).toEqual([expect.stringMatching(/overlap/)]);
  });

  it("an optional span is found once, does not overlap a label, and may have no fix", () => {
    expect(parseDataset(line({ expected: { optional: [{ original: "to work", fix: ["to the office"] }] } })).problems).toEqual([]);
    expect(parseDataset(line({ expected: { optional: [{ original: "He go", fix: [] }] } })).problems).toEqual([expect.stringMatching(/overlap/)]);
    expect(parseDataset(line({ expected: { optional: [{ original: "by car", fix: [] }] } })).problems).toEqual([expect.stringMatching(/not found/)]);
  });

  it("acceptableSentences covers alternatives and optional fixes (applied or not)", () => {
    const i = JSON.parse(
      line({
        text: "My brother is tall. She has short hair.",
        expected: { errors: [{ original: "She has", fix: ["He has"], type: "word_choice", alt: [{ original: "brother", fix: ["sister"] }] }], optional: [{ original: "short hair", fix: ["short black hair"] }] },
      }),
    ) as EvalItem;
    expect(acceptableSentences(i)).toEqual([
      "My brother is tall. He has short hair.",
      "My brother is tall. He has short black hair.",
      "My sister is tall. She has short hair.",
      "My sister is tall. She has short black hair.",
    ]);
  });

  it("a not_checked item may also accept a normal check (none), as long as the expected issue comes first", () => {
    const thai = { text: "ฉันชอบ cat มาก", category: "edge" as const, tags: ["edge:mixed"], expected: { verdict: "not_checked" as const, errors: [], inputIssue: ["not_english" as const, "none" as const] } };
    expect(parseDataset(line(thai)).problems).toEqual([]);
    expect(parseDataset(line({ ...thai, expected: { ...thai.expected, inputIssue: ["none", "not_english"] } })).problems).toEqual([expect.stringMatching(/not_checked/)]);
  });
});
