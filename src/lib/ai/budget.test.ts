// The optional app cap (docs/plans/ai-plan.md D6, 3.7): pure parts. The month sum itself is in ledger.int.test.ts.
import { describe, expect, it } from "vitest";
import { capMicroUsd, checkBudget, monthBounds } from "./budget";

const cap = (monthlyCapUsd: number | null) => ({ monthlyCapUsd });

describe("checkBudget", () => {
  it("no AI_MONTHLY_CAP_USD = no app cap: always ok (the Claude Console account limit is the cap)", () => {
    expect(checkBudget(cap(null), 0)).toBe("ok");
    expect(checkBudget(cap(null), 10 ** 12)).toBe("ok");
  });

  it("under the cap is ok; exactly at it or over it is cap_reached", () => {
    expect(checkBudget(cap(2), 1_999_999)).toBe("ok");
    expect(checkBudget(cap(2), 2_000_000)).toBe("cap_reached");
    expect(checkBudget(cap(2), 2_000_001)).toBe("cap_reached");
  });

  it("a fractional cap is converted to whole micro-USD without float error", () => {
    expect(capMicroUsd(cap(0.1))).toBe(100_000);
    expect(capMicroUsd(cap(2.5))).toBe(2_500_000);
    expect(capMicroUsd(cap(null))).toBeNull();
    expect(checkBudget(cap(0.1), 99_999)).toBe("ok");
    expect(checkBudget(cap(0.1), 100_000)).toBe("cap_reached");
  });
});

describe("monthBounds (the calendar month of the learner's zone, as 'today' is computed elsewhere)", () => {
  it("Asia/Bangkok: 1 December starts at 30 November 17:00 UTC", () => {
    expect(monthBounds(new Date("2026-11-30T17:00:00.000Z"), "Asia/Bangkok")).toEqual({
      start: new Date("2026-11-30T17:00:00.000Z"),
      end: new Date("2026-12-31T17:00:00.000Z"),
    });
    // one millisecond earlier is still November in Bangkok
    expect(monthBounds(new Date("2026-11-30T16:59:59.999Z"), "Asia/Bangkok")).toEqual({
      start: new Date("2026-10-31T17:00:00.000Z"),
      end: new Date("2026-11-30T17:00:00.000Z"),
    });
  });

  it("rolls over the year", () => {
    expect(monthBounds(new Date("2027-01-15T00:00:00.000Z"), "Asia/Bangkok")).toEqual({
      start: new Date("2026-12-31T17:00:00.000Z"),
      end: new Date("2027-01-31T17:00:00.000Z"),
    });
  });

  it("follows another zone, and falls back to Asia/Bangkok for a bad one", () => {
    // 1 Dec 03:00 UTC is still 30 Nov in New York (UTC-5)
    expect(monthBounds(new Date("2026-12-01T03:00:00.000Z"), "America/New_York")).toEqual({
      start: new Date("2026-11-01T04:00:00.000Z"), // EDT until 1 Nov 06:00 UTC
      end: new Date("2026-12-01T05:00:00.000Z"),
    });
    expect(monthBounds(new Date("2026-11-30T17:00:00.000Z"), "Not/AZone")).toEqual(monthBounds(new Date("2026-11-30T17:00:00.000Z"), "Asia/Bangkok"));
  });
});
