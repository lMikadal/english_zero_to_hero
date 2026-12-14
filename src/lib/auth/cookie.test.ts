// The session cookie (docs/plans/login-plan.md D) and who sent a request (for Secure and for the login throttle).
import { describe, expect, it } from "vitest";
import { FORWARDED_HEADER, PEER_HEADER, PROXY_HEADER } from "@/lib/access/client-ip";
import { clearedSessionCookie, cookieSecure, loginClientKey, readSessionToken, sessionCookie } from "./cookie";
import { SESSION_TTL_MS } from "./session";

const TOKEN = "A".repeat(43);
const h = (o: Record<string, string>) => new Headers(o);
/** what the peer stamp writes for a request straight to the published port from this machine */
const DIRECT = { [PEER_HEADER]: "172.18.0.1", [FORWARDED_HEADER]: "", [PROXY_HEADER]: "" };
/** a request through `tailscale serve` (https), which adds X-Forwarded-For */
const VIA_SERVE = { [PEER_HEADER]: "127.0.0.1", [FORWARDED_HEADER]: "100.101.102.103", [PROXY_HEADER]: "x-forwarded-for,x-forwarded-proto" };

const attrs = (c: string) => c.split(";").map((s) => s.trim());

describe("sessionCookie", () => {
  const now = new Date("2026-12-14T00:00:00Z");
  it("is ezh_session, HttpOnly, SameSite=Lax, Path=/, Max-Age 365 days, Secure only when asked", () => {
    const c = sessionCookie(TOKEN, new Date(now.getTime() + SESSION_TTL_MS), now, true);
    expect(attrs(c)).toEqual([`ezh_session=${TOKEN}`, "Path=/", `Max-Age=${365 * 24 * 60 * 60}`, "HttpOnly", "SameSite=Lax", "Secure"]);
    const plain = sessionCookie(TOKEN, new Date(now.getTime() + SESSION_TTL_MS), now, false);
    expect(attrs(plain)).not.toContain("Secure");
    expect(attrs(plain)).toContain("HttpOnly");
  });
  it("never has a Domain (host-only) and never a negative Max-Age", () => {
    const c = sessionCookie(TOKEN, new Date(now.getTime() - 1000), now, false);
    expect(c).not.toMatch(/domain/i);
    expect(attrs(c)).toContain("Max-Age=0");
  });
  it("refuses to write something that is not a token", () => {
    expect(() => sessionCookie("x; Domain=evil", new Date(), now, false)).toThrow();
  });
});

describe("clearedSessionCookie", () => {
  it("expires the cookie with the same name, path and flags", () => {
    expect(attrs(clearedSessionCookie(true))).toEqual(["ezh_session=", "Path=/", "Max-Age=0", "HttpOnly", "SameSite=Lax", "Secure"]);
    expect(attrs(clearedSessionCookie(false))).not.toContain("Secure");
  });
});

describe("cookieSecure", () => {
  it("is false for a request from this machine straight to the port (dev localhost, e2e 127.0.0.1:3196, the host browser)", () => {
    expect(cookieSecure(h(DIRECT), {})).toBe(false);
    expect(cookieSecure(h({ ...DIRECT, [PEER_HEADER]: "127.0.0.1" }), {})).toBe(false);
    expect(cookieSecure(h({ ...DIRECT, [PEER_HEADER]: "::1" }), {})).toBe(false);
  });
  it("is true through tailscale serve (https) and for any device that is not this machine", () => {
    expect(cookieSecure(h(VIA_SERVE), {})).toBe(true);
    expect(cookieSecure(h({ ...DIRECT, [PEER_HEADER]: "100.101.102.103" }), {})).toBe(true);
  });
  it("is true (the safe side) when the peer stamp is missing or the sender cannot be told", () => {
    expect(cookieSecure(h({}), {})).toBe(true);
    expect(cookieSecure(h({ ...DIRECT, [PROXY_HEADER]: "x-forwarded-host" }), {})).toBe(true);
  });
  it("does not depend on ALLOWED_IPS being set", () => {
    expect(cookieSecure(h(VIA_SERVE), { ALLOWED_IPS: "" })).toBe(true);
    expect(cookieSecure(h(VIA_SERVE), { ALLOWED_IPS: "100.101.102.103" })).toBe(true);
  });
});

describe("loginClientKey (the throttle's IP)", () => {
  it("is the device's address through serve, 'local' for this machine, 'unknown' otherwise", () => {
    expect(loginClientKey(h(VIA_SERVE), {})).toBe("100.101.102.103");
    expect(loginClientKey(h(DIRECT), {})).toBe("local");
    expect(loginClientKey(h({}), {})).toBe("unknown");
  });
});

describe("readSessionToken", () => {
  it("reads ezh_session from a Cookie header, ignoring the others", () => {
    expect(readSessionToken(`ezh-theme=dark; ezh_session=${TOKEN}; x=1`)).toBe(TOKEN);
    expect(readSessionToken(`ezh_session=${TOKEN}`)).toBe(TOKEN);
  });
  it("is null when absent, empty or not the token's shape", () => {
    expect(readSessionToken(null)).toBeNull();
    expect(readSessionToken("")).toBeNull();
    expect(readSessionToken("ezh_session=")).toBeNull();
    expect(readSessionToken("ezh_session=short")).toBeNull();
    expect(readSessionToken("xezh_session=" + TOKEN)).toBeNull();
  });
});
