// The "purge before the app shows anything" flag (review 2026-12-14, docs/plans/login-plan.md L.4): set by the sign-in form
// when the worker's copies of the previous learner's pages could not be purged, read by the server (root layout) and the
// page, cleared only after a purge succeeded.
import { afterEach, describe, expect, it } from "vitest";
import { browserPurgeFlag, hasPurgeFlag, PURGE_FLAG_COOKIE } from "./purge-flag";

afterEach(() => {
  document.cookie = `${PURGE_FLAG_COOKIE}=; Path=/; Max-Age=0`;
});

describe("purge flag", () => {
  it("is a cookie the server can read", () => {
    expect(PURGE_FLAG_COOKIE).toBe("ezh_purge_required");
    expect(hasPurgeFlag(undefined)).toBe(false);
    expect(hasPurgeFlag("")).toBe(false);
    expect(hasPurgeFlag("ezh_purge_required=1")).toBe(true);
    expect(hasPurgeFlag("a=b; ezh_purge_required=1; c=d")).toBe(true);
    expect(hasPurgeFlag("ezh_purge_required=0")).toBe(false);
    expect(hasPurgeFlag("x_ezh_purge_required=1")).toBe(false);
  });
  it("set, get and clear in the browser", () => {
    expect(browserPurgeFlag.get()).toBe(false);
    browserPurgeFlag.set();
    expect(browserPurgeFlag.get()).toBe(true);
    browserPurgeFlag.clear();
    expect(browserPurgeFlag.get()).toBe(false);
  });
});
