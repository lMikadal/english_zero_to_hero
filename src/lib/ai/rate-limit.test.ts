import { describe, expect, it } from "vitest";
import { AI_CALL_DEADLINE_MS, AI_HOURLY_LIMITS, AI_IN_FLIGHT_STALE_MS, AI_MAX_CALLS_PER_HOUR, rateLimitDecision } from "./rate-limit";

const NOW = new Date("2026-12-13T05:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const MIN = 60_000;
const calls = (n: number, firstAgoMs: number, stepMs = MIN) => Array.from({ length: n }, (_, i) => ({ createdAt: ago(firstAgoMs - i * stepMs), finishedAt: ago(firstAgoMs - i * stepMs) }));

describe("the plan's numbers (3.7)", () => {
  it("1 request in flight, 20 per hour; a call is cut before its in-flight marker goes stale", () => {
    expect(AI_MAX_CALLS_PER_HOUR).toBe(20);
    expect(AI_IN_FLIGHT_STALE_MS).toBe(60_000);
    expect(AI_CALL_DEADLINE_MS).toBeLessThan(AI_IN_FLIGHT_STALE_MS);
  });
});

describe("rateLimitDecision", () => {
  it("no call yet: allowed", () => {
    expect(rateLimitDecision([], NOW)).toEqual({ ok: true });
  });

  it("19 calls in the last hour: allowed; the 21st request (20 already): busy until the oldest leaves the hour", () => {
    expect(rateLimitDecision(calls(19, 50 * MIN), NOW)).toEqual({ ok: true });
    // oldest 50 min ago -> leaves the window in 10 min
    expect(rateLimitDecision(calls(20, 50 * MIN), NOW)).toEqual({ ok: false, retryAfterSeconds: 600 });
  });

  it("more than 20 rows (e.g. cap refusals): waits until the count drops below 20", () => {
    // 22 rows (59.5, 58.5, 57.5 ... min ago), the oldest 3 must leave: the third oldest is 57.5 min ago -> 150 s
    expect(rateLimitDecision(calls(22, 59.5 * MIN, MIN), NOW)).toEqual({ ok: false, retryAfterSeconds: 150 });
  });

  it("a row exactly one hour old no longer counts", () => {
    const rows = [...calls(1, 60 * MIN), ...calls(19, 30 * MIN)];
    expect(rateLimitDecision(rows, NOW)).toEqual({ ok: true });
  });

  it("an unfinished call younger than the stale limit blocks; retry when it goes stale", () => {
    expect(rateLimitDecision([{ createdAt: ago(20_000), finishedAt: null }], NOW)).toEqual({ ok: false, retryAfterSeconds: 40 });
  });

  it("an unfinished call older than the stale limit (a crashed server) does not block, but still counts in the hour", () => {
    expect(rateLimitDecision([{ createdAt: ago(60_000), finishedAt: null }], NOW)).toEqual({ ok: true });
    const rows = [{ createdAt: ago(61_000), finishedAt: null }, ...calls(19, 30 * MIN)];
    expect(rateLimitDecision(rows, NOW)).toMatchObject({ ok: false });
  });

  it("both limits: the longer wait", () => {
    const rows = [...calls(19, 50 * MIN), { createdAt: ago(10_000), finishedAt: null }];
    expect(rateLimitDecision(rows, NOW)).toEqual({ ok: false, retryAfterSeconds: 600 });
  });

  it("never answers less than 1 second", () => {
    expect(rateLimitDecision([{ createdAt: ago(59_999), finishedAt: null }], NOW)).toEqual({ ok: false, retryAfterSeconds: 1 });
  });
});

describe("per feature (PR 7: the conversation route)", () => {
  it("each feature has its own hourly count: writing 20, conversation 24 (3 full conversations of 8 turns)", () => {
    expect(AI_HOURLY_LIMITS).toEqual({ writing: AI_MAX_CALLS_PER_HOUR, conversation: 24 });
  });

  it("only the rows of the feature count in its hour", () => {
    const writing = calls(20, 50 * MIN).map((r) => ({ ...r, feature: "writing" as const }));
    expect(rateLimitDecision(writing, NOW, { feature: "conversation", perHour: 24 })).toEqual({ ok: true });
    expect(rateLimitDecision(writing, NOW, { feature: "writing", perHour: 20 })).toMatchObject({ ok: false });
  });

  it("the conversation's own limit: 23 allowed, 24 busy until the oldest leaves the hour", () => {
    const conv = (n: number) => calls(n, 50 * MIN).map((r) => ({ ...r, feature: "conversation" as const }));
    expect(rateLimitDecision(conv(23), NOW, { feature: "conversation", perHour: 24 })).toEqual({ ok: true });
    expect(rateLimitDecision(conv(24), NOW, { feature: "conversation", perHour: 24 })).toEqual({ ok: false, retryAfterSeconds: 600 });
  });

  it("one call in flight across both features: an unfinished row of the other feature blocks too", () => {
    const other = [{ createdAt: ago(20_000), finishedAt: null, feature: "writing" as const }];
    expect(rateLimitDecision(other, NOW, { feature: "conversation", perHour: 24 })).toEqual({ ok: false, retryAfterSeconds: 40 });
    const conv = [{ createdAt: ago(20_000), finishedAt: null, feature: "conversation" as const }];
    expect(rateLimitDecision(conv, NOW, { feature: "writing", perHour: 20 })).toEqual({ ok: false, retryAfterSeconds: 40 });
  });
});
