// @vitest-environment node
// Session tokens and the lifetime rule (docs/plans/login-plan.md A, D; M1): the pure parts. The database parts are in
// session.int.test.ts.
import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dueForRenewal, isWellFormedToken, newSessionToken, RENEW_AFTER_MS, SESSION_COOKIE, SESSION_TTL_MS, sessionIdOf } from "./session";

afterEach(() => vi.restoreAllMocks());

const DAY = 24 * 60 * 60 * 1000;

describe("session token", () => {
  it("is 32 bytes (256 bits) from crypto.randomBytes, base64url (43 characters, no padding)", () => {
    const spy = vi.spyOn(crypto, "randomBytes");
    const t = newSessionToken();
    expect(spy).toHaveBeenCalledWith(32);
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(t, "base64url")).toHaveLength(32);
  });
  it("is different every time", () => {
    const seen = new Set(Array.from({ length: 200 }, () => newSessionToken()));
    expect(seen.size).toBe(200);
  });
  it("only its SHA-256 (hex) is the stored id, and the id does not contain the token", () => {
    const t = newSessionToken();
    const id = sessionIdOf(t);
    expect(id).toBe(crypto.createHash("sha256").update(t).digest("hex"));
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(id).not.toContain(t);
  });
  it("isWellFormedToken accepts exactly the shape newSessionToken makes", () => {
    expect(isWellFormedToken(newSessionToken())).toBe(true);
    for (const bad of ["", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}=`, `${"a".repeat(42)}+`, `${"a".repeat(42)}/`, " ".repeat(43), undefined, null, 42]) {
      expect(isWellFormedToken(bad as unknown as string), String(bad)).toBe(false);
    }
  });
  it("the cookie is called ezh_session", () => {
    expect(SESSION_COOKIE).toBe("ezh_session");
  });
});

describe("lifetime (M1: 365 days from the last use)", () => {
  it("lasts 365 days and is renewed at most once a day", () => {
    expect(SESSION_TTL_MS).toBe(365 * DAY);
    expect(RENEW_AFTER_MS).toBe(DAY);
  });
  it("is due for renewal only when the last renewal is more than a day old", () => {
    const last = new Date("2026-12-01T10:00:00Z");
    expect(dueForRenewal(last, new Date(last.getTime() + DAY - 1))).toBe(false);
    expect(dueForRenewal(last, new Date(last.getTime() + DAY))).toBe(false);
    expect(dueForRenewal(last, new Date(last.getTime() + DAY + 1))).toBe(true);
    expect(dueForRenewal(last, new Date(last.getTime() - 5))).toBe(false); // clock went back: no renewal
  });
});
