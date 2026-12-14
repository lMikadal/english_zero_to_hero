// @vitest-environment node
// The pessimistic spend bounds of the AI routes (docs/plans/ai-plan.md 3.10): computed, never typed by hand. The plan
// must hold exactly the table this file computes, and the contexts must be at least as costly as any real content.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AI_MODELS } from "./config";
import { maxCallCostMicroUsd, estimateTokens } from "./pricing";
import { AI_HOURLY_LIMITS } from "./rate-limit";
import { worstCaseTurnRequest } from "./conversation/cost";
import { worstCaseWritingRequest } from "./writing/cost";
import { BOUND_CONTEXTS, HOURS_PER_MONTH, spendBounds, spendBoundsTable } from "./spend-bounds";

const root = path.resolve(import.meta.dirname, "../../..");
type Ex = { type: string; prompt?: string; scenario?: { en: string }; aiRole?: string; goals?: { en: string }[] };
const lessons = fs
  .readdirSync(path.join(root, "content/lessons"))
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(fs.readFileSync(path.join(root, "content/lessons", f), "utf8")) as { vocab: string[]; sections: { exercises: Ex[] }[] });
const exercises = lessons.flatMap((l) => l.sections.flatMap((s) => s.exercises));
const maxTokens = (texts: string[]) => Math.max(0, ...texts.map(estimateTokens));
const vocabWords = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return vocabWords(p);
    if (!e.name.endsWith(".json")) return [];
    const data = JSON.parse(fs.readFileSync(p, "utf8")) as unknown;
    return Array.isArray(data) ? (data as { word: string }[]).map((v) => v.word) : [];
  });

describe("the contexts cost at least as much as any real content", () => {
  const c = BOUND_CONTEXTS.conversation;
  const w = BOUND_CONTEXTS.writing;
  const roleplays = exercises.filter((e) => e.type === "roleplay");
  const words = vocabWords(path.join(root, "content/vocab"));

  it("roleplay: scenario, role, each goal, the number of goals, the lesson's words", () => {
    expect(roleplays.length).toBeGreaterThan(30);
    expect(words.length).toBeGreaterThan(1000);
    expect(estimateTokens(c.scenario)).toBeGreaterThanOrEqual(maxTokens(roleplays.map((e) => e.scenario!.en)));
    expect(estimateTokens(c.aiRole)).toBeGreaterThanOrEqual(maxTokens(roleplays.map((e) => e.aiRole!)));
    for (const g of c.goals) expect(estimateTokens(g)).toBeGreaterThanOrEqual(maxTokens(roleplays.flatMap((e) => e.goals!.map((x) => x.en))));
    expect(c.goals.length).toBeGreaterThanOrEqual(Math.max(...roleplays.map((e) => e.goals!.length)));
    expect(c.targetWords.length).toBeGreaterThanOrEqual(Math.max(...lessons.map((l) => l.vocab.length)));
    for (const t of c.targetWords) expect(estimateTokens(t)).toBeGreaterThanOrEqual(maxTokens(words));
  });

  it("writing: the task prompt and the target word", () => {
    expect(estimateTokens(w.prompt)).toBeGreaterThanOrEqual(maxTokens(exercises.filter((e) => e.type === "free_write" || e.type === "use_in_sentence").map((e) => e.prompt!)));
    for (const t of w.targetWords) expect(estimateTokens(t)).toBeGreaterThanOrEqual(maxTokens(words));
  });
});

describe("spendBounds", () => {
  it("conversation: the last turn is the most expensive call; an hour = the hourly limit x that call; a month = 30 days of hours", () => {
    expect(HOURS_PER_MONTH).toBe(24 * 30);
    for (const model of AI_MODELS) {
      const b = spendBounds(model).conversation;
      const turns = Array.from({ length: 8 }, (_, t) => maxCallCostMicroUsd(worstCaseTurnRequest(model, t, BOUND_CONTEXTS.conversation)));
      expect(b.call).toBe(Math.max(...turns));
      expect(b.call).toBe(turns[7]);
      expect(b.conversation).toBe(turns.reduce((a, x) => a + x, 0));
      expect(b.hour).toBe(AI_HOURLY_LIMITS.conversation * b.call);
      expect(b.month).toBe(HOURS_PER_MONTH * b.hour);
    }
  });

  it("writing: the longest text of the most expensive characters; 20 an hour", () => {
    for (const model of AI_MODELS) {
      const b = spendBounds(model).writing;
      expect(b.call).toBe(maxCallCostMicroUsd(worstCaseWritingRequest(model, BOUND_CONTEXTS.writing)));
      expect(b.hour).toBe(AI_HOURLY_LIMITS.writing * b.call);
      expect(b.month).toBe(HOURS_PER_MONTH * b.hour);
    }
  });

  it("the plan holds exactly the computed table (regenerate it from this test's output when prices or limits change)", () => {
    const table = spendBoundsTable();
    console.log(table);
    const plan = fs.readFileSync(path.join(root, "docs/plans/ai-plan.md"), "utf8");
    expect(plan).toContain(table);
  });
});
