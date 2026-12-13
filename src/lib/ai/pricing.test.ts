// What one Claude call costs in micro-USD (docs/plans/ai-plan.md 3.7): integer maths, always rounded up, never zero for a
// model the table does not know.
import { describe, expect, expectTypeOf, it } from "vitest";
import { AI_MODELS, type AiModel } from "./config";
import type { AiUsage } from "./port";
import { costMicroUsd, PRICES } from "./pricing";

const use = (over: Partial<AiUsage> = {}): AiUsage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, ...over });
const M = 1_000_000;

describe("PRICES", () => {
  it("has exactly one entry per model the app accepts (adding a model without a price fails typecheck)", () => {
    expectTypeOf<keyof typeof PRICES>().toEqualTypeOf<AiModel>();
    expect(Object.keys(PRICES).sort()).toEqual([...AI_MODELS].sort());
  });
});

describe("costMicroUsd", () => {
  it("is zero for zero usage, for every model", () => {
    for (const model of AI_MODELS) expect(costMicroUsd(model, use()), model).toBe(0);
  });

  it("Haiku 5.5: US$0.10 / US$0.50 per million input / output tokens", () => {
    expect(costMicroUsd("claude-haiku-5-5", use({ input: 100_000 }))).toBe(10_000);
    expect(costMicroUsd("claude-haiku-5-5", use({ output: M }))).toBe(500_000);
  });

  it("Sonnet 5.5: US$2 / US$10 per million", () => {
    expect(costMicroUsd("claude-sonnet-5-5", use({ input: M }))).toBe(2_000_000);
    expect(costMicroUsd("claude-sonnet-5-5", use({ output: M }))).toBe(10_000_000);
    expect(costMicroUsd("claude-sonnet-5-5", use({ input: 1, output: 1 }))).toBe(12);
  });

  it("Opus 5.5: US$4 / US$20 per million", () => {
    expect(costMicroUsd("claude-opus-5-5", use({ input: M, output: M }))).toBe(24_000_000);
  });

  it("cache reads: 0.05x input on Sonnet and Opus 5.5, 0.1x on Haiku 5.5", () => {
    expect(costMicroUsd("claude-sonnet-5-5", use({ cacheRead: M }))).toBe(100_000);
    expect(costMicroUsd("claude-opus-5-5", use({ cacheRead: M }))).toBe(200_000);
    expect(costMicroUsd("claude-haiku-5-5", use({ cacheRead: 100_000 }))).toBe(1_000);
  });

  it("cache writes: priced at the 1-hour rate (2x input), the higher of the two write prices, since usage does not say which", () => {
    expect(costMicroUsd("claude-sonnet-5-5", use({ cacheWrite: M }))).toBe(4_000_000);
    expect(costMicroUsd("claude-opus-5-5", use({ cacheWrite: M }))).toBe(8_000_000);
    expect(costMicroUsd("claude-haiku-5-5", use({ cacheWrite: 100_000 }))).toBe(20_000);
  });

  it("Haiku 5.5 above 100K prompt tokens (input + cache) uses the long-prompt card, US$0.50 / US$2.50, for the whole call", () => {
    expect(costMicroUsd("claude-haiku-5-5", use({ input: 100_000, output: 1_000 }))).toBe(10_000 + 500);
    expect(costMicroUsd("claude-haiku-5-5", use({ input: 100_001, output: 1_000 }))).toBe(Math.ceil(100_001 * 0.5) + 2_500);
    // the prompt counts cached tokens too
    expect(costMicroUsd("claude-haiku-5-5", use({ input: 50_000, cacheRead: 60_000 }))).toBe(25_000 + 3_000);
  });

  it("rounds the total up to the next micro-USD, never down", () => {
    expect(costMicroUsd("claude-haiku-5-5", use({ input: 1 }))).toBe(1); // 0.1
    expect(costMicroUsd("claude-haiku-5-5", use({ input: 10 }))).toBe(1); // exactly 1
    expect(costMicroUsd("claude-haiku-5-5", use({ input: 11 }))).toBe(2); // 1.1
    expect(costMicroUsd("claude-haiku-5-5", use({ input: 1, output: 1 }))).toBe(1); // 0.6: rounded once, on the sum
    expect(costMicroUsd("claude-haiku-5-5", use({ input: 3 }))).toBe(1); // 0.3, no 0.30000000000000004
  });

  it("is exact for large counts (no float error, no overflow)", () => {
    // (2^40 + 1) x 20000 nano-USD needs 55 bits: a float product would be off
    expect(costMicroUsd("claude-opus-5-5", use({ output: 2 ** 40 + 1 }))).toBe(21_990_232_555_540);
    // output is not prompt, so the standard card: 61_728_394.5 rounded up
    expect(costMicroUsd("claude-haiku-5-5", use({ output: 123_456_789 }))).toBe(61_728_395);
  });

  it("a model the table does not know (e.g. a server-side fallback) is priced at the most expensive known rate, never zero, never a throw", () => {
    expect(costMicroUsd("claude-opus-5", use({ input: M, output: M }))).toBe(24_000_000);
    expect(costMicroUsd("claude-sonnet-5", use({ cacheRead: M, cacheWrite: M }))).toBe(200_000 + 8_000_000);
    expect(costMicroUsd("", use({ input: 1 }))).toBe(4);
    expect(costMicroUsd("something-else", use({ input: 1 }))).toBeGreaterThan(0);
  });

  it("treats a negative or non-finite count as zero and a fractional one as the next whole token", () => {
    expect(costMicroUsd("claude-sonnet-5-5", use({ input: -5, output: Number.NaN, cacheRead: Number.POSITIVE_INFINITY }))).toBe(0);
    expect(costMicroUsd("claude-sonnet-5-5", use({ input: 1.2 }))).toBe(4);
  });
});
