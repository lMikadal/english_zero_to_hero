// The most one full conversation (8 learner turns) can cost, per model: the number written in docs/plans/ai-plan.md.
import { describe, expect, it } from "vitest";
import { AI_MODELS } from "../config";
import { maxCallCostMicroUsd } from "../pricing";
import { CONVERSATION_MAX_TURNS } from "@/lib/conversation/contract";
import { buildConversationRequest } from "./prompt";
import { WORST_CASE_CHAR, worstCaseConversationCostMicroUsd, worstCaseTurnRequest } from "./cost";

// above the longest roleplay in content/ (scenario 151, role 74, 4 goals of up to 60 characters, 9 lesson words; at most 6 goals)
const CONTEXT = { scenario: "s".repeat(200), aiRole: "r".repeat(80), goals: Array<string>(6).fill("g".repeat(80)), level: "B1" as const, targetWords: Array<string>(12).fill("w".repeat(15)) };

describe("worstCaseConversationCostMicroUsd", () => {
  it("is the sum of the maximum cost of each of the 8 turns, each with the longest history the contract allows", () => {
    for (const model of AI_MODELS) {
      let sum = 0;
      for (let t = 0; t < CONVERSATION_MAX_TURNS; t++) sum += maxCallCostMicroUsd(worstCaseTurnRequest(model, t, CONTEXT));
      expect(worstCaseConversationCostMicroUsd(model, CONTEXT)).toBe(sum);
    }
  });

  it("each turn's request is the longest of its kind: full-length lines made of the characters that cost the most", () => {
    const last = worstCaseTurnRequest("claude-haiku-5-5", 7, CONTEXT);
    const first = worstCaseTurnRequest("claude-haiku-5-5", 0, CONTEXT);
    expect(maxCallCostMicroUsd(last)).toBeGreaterThan(maxCallCostMicroUsd(first));
    expect(() => worstCaseTurnRequest("claude-haiku-5-5", 8, CONTEXT)).toThrow(RangeError);
  });

  it("prints the numbers for the plan (US$ per full conversation)", () => {
    const rows = AI_MODELS.map((m) => `${m}: $${(worstCaseConversationCostMicroUsd(m, CONTEXT) / 1e6).toFixed(4)}`);
    console.log(`worst case of one full conversation: ${rows.join(", ")}`);
    // a sanity bound: even the most expensive model stays well under a dollar per conversation
    for (const m of AI_MODELS) expect(worstCaseConversationCostMicroUsd(m, CONTEXT)).toBeLessThan(1_000_000);
  });

  it("the filler is the character that costs the most in the estimate, once escaped into the JSON block", () => {
    // the contract counts UTF-16 units (string length), so every filler fills the same length
    const fill = (c: string, n: number) => c.repeat(n / c.length);
    const costWith = (c: string) =>
      maxCallCostMicroUsd(buildConversationRequest({ model: "claude-haiku-5-5", ...CONTEXT, history: [{ role: "learner", text: fill(c, 300) }, { role: "ai", text: fill(c, 200) }], message: fill(c, 300) }));
    const worst = costWith(WORST_CASE_CHAR);
    for (const c of ["a", "<", ">", '"', "\\", "\u0001", "ก", "é", "–", "😀"]) expect(costWith(c), JSON.stringify(c)).toBeLessThanOrEqual(worst);
  });
});
