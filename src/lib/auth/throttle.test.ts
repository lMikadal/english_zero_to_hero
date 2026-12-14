// The login throttle (docs/plans/login-plan.md D): per (IP, login key) pair, 5 failures within 15 minutes = refused until the
// first of them is 15 minutes old. In memory, bounded, never locks the account or another name or device.
import { describe, expect, it } from "vitest";
import { createLoginThrottle, LOGIN_THROTTLE } from "./throttle";

const MIN = 60_000;
function clock(start = Date.parse("2026-12-14T10:00:00Z")) {
  let t = start;
  return { now: () => t, advance: (ms: number) => void (t += ms) };
}

describe("login throttle", () => {
  it("rule: 5 failures in 15 minutes, at most 1000 pairs remembered", () => {
    expect(LOGIN_THROTTLE).toEqual({ maxFailures: 5, windowMs: 15 * MIN, maxEntries: 1000, maxInFlightPerIp: 2 });
  });

  it("per-IP in-flight cap: enter() admits 2 per IP at a time, leave() frees a slot, other IPs are independent, idle IPs hold no memory", () => {
    const t = createLoginThrottle({ now: clock().now });
    expect(t.enter("A")).toBe(true);
    expect(t.enter("A")).toBe(true);
    expect(t.enter("A")).toBe(false);
    expect(t.enter("B")).toBe(true);
    expect(t.inFlight("A")).toBe(2);
    t.leave("A");
    expect(t.enter("A")).toBe(true);
    t.leave("A");
    t.leave("A");
    t.leave("B");
    expect([t.inFlight("A"), t.inFlight("B"), t.inFlightIps()]).toEqual([0, 0, 0]);
    t.leave("A"); // an extra leave never goes negative
    expect(t.inFlight("A")).toBe(0);
  });

  it("allows 5 failures; the 6th try is refused with Retry-After until the first failure is 15 minutes old", () => {
    const c = clock();
    const t = createLoginThrottle({ now: c.now });
    for (let i = 0; i < 5; i++) {
      expect(t.check("100.1.1.1", "ploy")).toEqual({ ok: true });
      t.fail("100.1.1.1", "ploy");
      c.advance(1 * MIN);
    }
    // first failure at 0, now at 5 min: 10 minutes left
    expect(t.check("100.1.1.1", "ploy")).toEqual({ ok: false, retryAfterSec: 10 * 60 });
    c.advance(10 * MIN - 1000);
    expect(t.check("100.1.1.1", "ploy")).toEqual({ ok: false, retryAfterSec: 1 });
    c.advance(1000);
    // the first failure has left the window: 4 in the window, one more try is allowed
    expect(t.check("100.1.1.1", "ploy")).toEqual({ ok: true });
    t.fail("100.1.1.1", "ploy");
    expect(t.check("100.1.1.1", "ploy").ok).toBe(false);
  });

  it("Retry-After is a whole number of seconds, at least 1", () => {
    const c = clock();
    const t = createLoginThrottle({ now: c.now });
    for (let i = 0; i < 5; i++) t.fail("ip", "k");
    c.advance(15 * MIN - 1);
    expect(t.check("ip", "k")).toEqual({ ok: false, retryAfterSec: 1 });
  });

  it("does not lock out a different name from the same device, nor the same name from another device", () => {
    const c = clock();
    const t = createLoginThrottle({ now: c.now });
    for (let i = 0; i < 5; i++) t.fail("100.1.1.1", "ploy");
    expect(t.check("100.1.1.1", "ploy").ok).toBe(false);
    expect(t.check("100.1.1.1", "owner")).toEqual({ ok: true });
    expect(t.check("100.2.2.2", "ploy")).toEqual({ ok: true });
  });

  it("the pair key cannot be confused by a name that contains the separator", () => {
    const t = createLoginThrottle({ now: clock().now });
    for (let i = 0; i < 5; i++) t.fail("a", "b c");
    expect(t.check("a b", "c")).toEqual({ ok: true });
    expect(t.check("a\u0000b", "c")).toEqual({ ok: true });
  });

  it("a success clears the failures of that pair only", () => {
    const t = createLoginThrottle({ now: clock().now });
    for (let i = 0; i < 4; i++) {
      t.fail("ip", "ploy");
      t.fail("ip", "owner");
    }
    t.succeed("ip", "ploy");
    t.fail("ip", "ploy");
    t.fail("ip", "owner");
    expect(t.check("ip", "ploy")).toEqual({ ok: true });
    expect(t.check("ip", "owner").ok).toBe(false);
  });

  it("bounded memory: never more than maxEntries pairs, and at most maxFailures timestamps per pair", () => {
    const c = clock();
    const t = createLoginThrottle({ now: c.now, maxEntries: 50 });
    for (let i = 0; i < 500; i++) {
      t.fail(`ip-${i}`, "k");
      c.advance(1);
    }
    expect(t.size()).toBeLessThanOrEqual(50);
    for (let i = 0; i < 100; i++) t.fail("one", "pair");
    expect(t.failuresHeld("one", "pair")).toBeLessThanOrEqual(LOGIN_THROTTLE.maxFailures);
  });

  it("when full, expired pairs are dropped first, and a pair that is still blocked survives a flood of other pairs", () => {
    const c = clock();
    const t = createLoginThrottle({ now: c.now, maxEntries: 50 });
    for (let i = 0; i < 40; i++) t.fail(`old-${i}`, "k");
    c.advance(16 * MIN); // all of those are out of the window now
    for (let i = 0; i < 5; i++) t.fail("attacker", "owner");
    for (let i = 0; i < 45; i++) t.fail(`new-${i}`, "k");
    expect(t.size()).toBeLessThanOrEqual(50);
    expect(t.check("attacker", "owner").ok).toBe(false);
    // still full of live pairs: the ones that are not blocked are evicted before a blocked one
    for (let i = 0; i < 200; i++) t.fail(`flood-${i}`, "k");
    expect(t.size()).toBeLessThanOrEqual(50);
    expect(t.check("attacker", "owner").ok).toBe(false);
  });
});
