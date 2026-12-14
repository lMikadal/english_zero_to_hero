// The login throttle (docs/plans/login-plan.md D), the one rule: per (IP, login key), 5 failures within 15 minutes = refused
// (429 + Retry-After) until the first of them is 15 minutes old. Checked BEFORE the scrypt queue (src/lib/auth/login.ts).
// In memory of this one process (a restart clears it); never locks an account, another name or another device.
// Bounded: at most maxEntries pairs, at most maxFailures timestamps per pair. When full, pairs whose failures have all left
// the window go first, then the oldest pairs that are not blocked, and a blocked pair only when every pair is blocked.
// Per IP, at most maxInFlightPerIp attempts may be between the check and their answer (enter/leave): one device cannot
// fill the scrypt queue (1 running + 8 waiting) on its own. check() and fail() are not one atomic step, so with this cap
// a pair can get at most maxFailures + maxInFlightPerIp - 1 = 6 wrong guesses into one window, not 5.

// maxInFlightTotal = the scrypt queue's size (MAX_SCRYPT_IN_PROCESS in ./password, kept equal by throttle.test.ts), and its
// last slot only goes to a device with nothing in flight (review 2026-12-14): one device holds at most 2, and the devices
// that are trying already can never take the slot a device with no try going needs.
export const LOGIN_THROTTLE = { maxFailures: 5, windowMs: 15 * 60_000, maxEntries: 1000, maxInFlightPerIp: 2, maxInFlightTotal: 9 } as const;

export type ThrottleCheck = { ok: true } | { ok: false; retryAfterSec: number };

export type LoginThrottle = {
  check(ip: string, key: string): ThrottleCheck;
  fail(ip: string, key: string): void;
  succeed(ip: string, key: string): void;
  size(): number;
  failuresHeld(ip: string, key: string): number;
  /** Take an in-flight slot for this IP; false = busy (this device has maxInFlightPerIp going, or the queue is full, or only the
   * reserved last slot is left and this device already has one going). */
  enter(ip: string): boolean;
  /** Give the slot back (always, in a finally). */
  leave(ip: string): void;
  inFlight(ip: string): number;
  /** IPs that hold a slot now (idle IPs hold no memory) */
  inFlightIps(): number;
};

export function createLoginThrottle(opts: { now?: () => number; maxEntries?: number } = {}): LoginThrottle {
  const now = opts.now ?? Date.now;
  const { maxFailures, windowMs } = LOGIN_THROTTLE;
  const maxEntries = opts.maxEntries ?? LOGIN_THROTTLE.maxEntries;
  // Map keeps insertion order: a pair is re-inserted on every failure, so the first entries are the least recently failed
  const failures = new Map<string, number[]>();
  // JSON of the pair: no name or IP can contain a separator that makes two pairs one
  const pairKey = (ip: string, key: string) => JSON.stringify([ip, key]);
  const live = (times: number[], t: number) => times.filter((x) => t - x < windowMs);
  const blocked = (times: number[]) => times.length >= maxFailures;
  const inFlight = new Map<string, number>();

  function makeRoom(t: number) {
    if (failures.size < maxEntries) return;
    for (const [k, times] of failures) if (live(times, t).length === 0) failures.delete(k);
    for (const [k, times] of failures) {
      if (failures.size < maxEntries) return;
      if (!blocked(live(times, t))) failures.delete(k);
    }
    for (const k of failures.keys()) {
      if (failures.size < maxEntries) return;
      failures.delete(k);
    }
  }

  return {
    check(ip, key) {
      const t = now();
      const k = pairKey(ip, key);
      const times = live(failures.get(k) ?? [], t);
      if (times.length === 0) failures.delete(k);
      if (!blocked(times)) return { ok: true };
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((times[0] + windowMs - t) / 1000)) };
    },
    fail(ip, key) {
      const t = now();
      const k = pairKey(ip, key);
      const times = live(failures.get(k) ?? [], t);
      failures.delete(k);
      makeRoom(t);
      failures.set(k, [...times, t].slice(-maxFailures));
    },
    succeed(ip, key) {
      failures.delete(pairKey(ip, key));
    },
    size: () => failures.size,
    enter(ip) {
      const n = inFlight.get(ip) ?? 0;
      if (n >= LOGIN_THROTTLE.maxInFlightPerIp) return false;
      let total = 0;
      for (const k of inFlight.values()) total += k;
      if (total >= LOGIN_THROTTLE.maxInFlightTotal) return false;
      if (total === LOGIN_THROTTLE.maxInFlightTotal - 1 && n > 0) return false; // the last slot: only for a device with none going
      inFlight.set(ip, n + 1);
      return true;
    },
    leave(ip) {
      const n = (inFlight.get(ip) ?? 0) - 1;
      if (n > 0) inFlight.set(ip, n);
      else inFlight.delete(ip);
    },
    inFlight: (ip) => inFlight.get(ip) ?? 0,
    inFlightIps: () => inFlight.size,
    failuresHeld: (ip, key) => failures.get(pairKey(ip, key))?.length ?? 0,
  };
}
