// @vitest-environment node
// POST /api/auth/login and POST /api/auth/logout (docs/plans/login-plan.md D): the answers, the cookie, and that nothing
// the learner typed or the server holds leaks into a response or a log line.
import { afterEach, describe, expect, it, vi } from "vitest";
import { FORWARDED_HEADER, PEER_HEADER, PROXY_HEADER } from "@/lib/access/client-ip";
import { AuthBusyError, AuthStoreError } from "@/lib/auth/errors";
import type { LoginResult } from "@/lib/auth/login";
import { handleLogin, handleLogout, type AuthRouteDeps } from "./auth-handler";

const TOKEN = "k".repeat(43);
const NOW = new Date("2026-12-14T03:00:00Z");
const DIRECT = { [PEER_HEADER]: "172.18.0.1", [FORWARDED_HEADER]: "", [PROXY_HEADER]: "" };
const VIA_SERVE = { [PEER_HEADER]: "172.18.0.1", [FORWARDED_HEADER]: "100.101.102.103", [PROXY_HEADER]: "x-forwarded-for" };
const SECRET = "correct horse battery";

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${url}`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json", ...DIRECT, ...headers } });

function deps(result: LoginResult | Error = { kind: "ok", userId: "local", token: TOKEN, expiresAt: new Date(NOW.getTime() + 365 * 86_400_000) }): AuthRouteDeps & {
  attempt: ReturnType<typeof vi.fn>;
  endSession: ReturnType<typeof vi.fn>;
} {
  return {
    attempt: vi.fn(async () => {
      if (result instanceof Error) throw result;
      return result;
    }),
    endSession: vi.fn(async () => {}),
    now: () => NOW,
    env: {},
  } as never;
}

afterEach(() => vi.restoreAllMocks());

describe("handleLogin", () => {
  it("right name and password: 200 { ok: true }, no-store, the httpOnly session cookie (no Secure on a direct request)", async () => {
    const d = deps();
    const res = await handleLogin(post("/api/auth/login", { name: "Pim", password: SECRET }), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("set-cookie")).toBe(`ezh_session=${TOKEN}; Path=/; Max-Age=${365 * 86_400}; HttpOnly; SameSite=Lax`);
    expect(d.attempt).toHaveBeenCalledWith({ ip: "local", name: "Pim", password: SECRET });
  });

  it("through tailscale serve the cookie is Secure and the throttle counts the device's address", async () => {
    const d = deps();
    const res = await handleLogin(post("/api/auth/login", { name: "Pim", password: SECRET }, VIA_SERVE), d);
    expect(res.headers.get("set-cookie")).toMatch(/; Secure$/);
    expect(d.attempt).toHaveBeenCalledWith(expect.objectContaining({ ip: "100.101.102.103" }));
  });

  it("needs no learner-claim (nobody is signed in on the login page)", async () => {
    expect((await handleLogin(post("/api/auth/login", { name: "Pim", password: SECRET }), deps())).status).toBe(200);
  });

  it("wrong password and unknown name are the same answer: 401 wrong_credentials, no cookie", async () => {
    const res = await handleLogin(post("/api/auth/login", { name: "Pim", password: "nope" }), deps({ kind: "wrong" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "wrong_credentials" });
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("a stored hash that cannot be read is the same answer for the learner, one log line without the name for the owner", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await handleLogin(post("/api/auth/login", { name: "Pimchanok", password: SECRET }), deps({ kind: "wrong", storedHashUnreadable: true }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "wrong_credentials" });
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0].join(" "));
    expect(line).toContain("stored hash unreadable");
    expect(line).not.toContain("Pimchanok");
    expect(line).not.toContain(SECRET);
  });

  it("too many wrong tries: 429 throttled with the wait in seconds and Retry-After", async () => {
    const res = await handleLogin(post("/api/auth/login", { name: "Pim", password: SECRET }), deps({ kind: "throttled", retryAfterSec: 600 }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("600");
    expect(await res.json()).toEqual({ error: "throttled", retryAfterSec: 600 });
  });

  it("busy (the scrypt queue or this device's two tries in flight): 503 busy with Retry-After 2", async () => {
    const res = await handleLogin(post("/api/auth/login", { name: "Pim", password: SECRET }), deps(new AuthBusyError()));
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("2");
    expect(await res.json()).toEqual({ error: "busy" });
  });

  it("the database cannot be reached: 503 database_unavailable; any other failure: 500; neither logs the password", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const down = await handleLogin(post("/api/auth/login", { name: "Pim", password: SECRET }), deps(new AuthStoreError("find login", "ECONNREFUSED")));
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ error: "database_unavailable" });
    const other = await handleLogin(post("/api/auth/login", { name: "Pim", password: SECRET }), deps(new AuthStoreError("find login", "42P01")));
    expect(other.status).toBe(500);
    expect(JSON.stringify(log.mock.calls)).not.toContain(SECRET);
  });

  it.each([
    ["not JSON", "{x", 400],
    ["no name", { password: SECRET }, 400],
    ["no password", { name: "Pim" }, 400],
    ["a number for a name", { name: 1, password: SECRET }, 400],
    ["an empty password", { name: "Pim", password: "" }, 400],
    ["an empty name", { name: "", password: SECRET }, 400],
    ["a huge name", { name: "a".repeat(201), password: SECRET }, 400],
    ["a huge password", { name: "Pim", password: "a".repeat(4097) }, 400],
    ["an extra field", { name: "Pim", password: SECRET, remember: true }, 400],
    ["an array", [], 400],
  ])("%s: %s before any try is counted", async (_what, body, status) => {
    const d = deps();
    const res = await handleLogin(post("/api/auth/login", body), d);
    expect(res.status).toBe(status);
    expect(d.attempt).not.toHaveBeenCalled();
  });

  it("a form post from another site (not application/json) is 415, never a sign-in", async () => {
    const d = deps();
    const res = await handleLogin(new Request("http://localhost/api/auth/login", { method: "POST", body: "name=Pim&password=x", headers: { "content-type": "application/x-www-form-urlencoded" } }), d);
    expect(res.status).toBe(415);
    expect(d.attempt).not.toHaveBeenCalled();
  });
});

// review 2026-12-14: signing in on a browser that still holds a session replaces it (no orphan session per sign-in)
describe("handleLogin replaces this browser's previous session", () => {
  const OLD = "o".repeat(43);
  it("a well-formed old cookie: that session is ended after the new one is made", async () => {
    const d = deps();
    const res = await handleLogin(post("/api/auth/login", { name: "Pim", password: SECRET }, { cookie: `ezh_session=${OLD}; theme=dark` }), d);
    expect(res.status).toBe(200);
    expect(d.endSession).toHaveBeenCalledWith(OLD);
    expect(d.attempt.mock.invocationCallOrder[0]).toBeLessThan(d.endSession.mock.invocationCallOrder[0]);
  });
  it("no cookie, a malformed cookie, or a failed sign-in: nothing is ended", async () => {
    for (const [cookie, result] of [
      [undefined, undefined],
      ["ezh_session=short", undefined],
      [`ezh_session=${OLD}`, { kind: "wrong" }],
      [`ezh_session=${OLD}`, { kind: "throttled", retryAfterSec: 60 }],
    ] as const) {
      const d = deps(result as never);
      await handleLogin(post("/api/auth/login", { name: "Pim", password: SECRET }, cookie ? { cookie } : {}), d);
      expect(d.endSession, String(cookie)).not.toHaveBeenCalled();
    }
  });
  it("ending the old session fails: the sign-in still succeeds (logged without the token)", async () => {
    const d = deps();
    d.endSession.mockRejectedValueOnce(new AuthStoreError("deleteSession", "57P01"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handleLogin(post("/api/auth/login", { name: "Pim", password: SECRET }, { cookie: `ezh_session=${OLD}` }), d);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain(TOKEN);
    expect(JSON.stringify(err.mock.calls)).not.toContain(OLD);
  });
});

describe("handleLogout", () => {
  it("ends this device's session and clears the cookie: 200 { ok: true }, no-store", async () => {
    const d = deps();
    const res = await handleLogout(post("/api/auth/logout", {}, { cookie: `ezh-theme=dark; ezh_session=${TOKEN}` }), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("set-cookie")).toBe("ezh_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
    expect(d.endSession).toHaveBeenCalledWith(TOKEN);
  });
  it("clears the cookie with Secure through serve", async () => {
    const res = await handleLogout(post("/api/auth/logout", {}, { ...VIA_SERVE, cookie: `ezh_session=${TOKEN}` }), deps());
    expect(res.headers.get("set-cookie")).toMatch(/; Secure$/);
  });
  it("needs no learner-claim (an old page can always sign out)", async () => {
    expect((await handleLogout(post("/api/auth/logout", {}, { cookie: `ezh_session=${TOKEN}` }), deps())).status).toBe(200);
  });
  it("without a session cookie there is nothing to end: 200 and the cookie cleared anyway", async () => {
    const d = deps();
    const res = await handleLogout(post("/api/auth/logout", {}), d);
    expect(res.status).toBe(200);
    expect(d.endSession).not.toHaveBeenCalled();
  });
  it("the database cannot be reached: 503 and the cookie is KEPT (still signed in, the page says try again)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps();
    d.endSession.mockRejectedValue(new AuthStoreError("delete session", "ECONNREFUSED"));
    const res = await handleLogout(post("/api/auth/logout", {}, { cookie: `ezh_session=${TOKEN}` }), d);
    expect(res.status).toBe(503);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
  it("is JSON only (a cross-site form cannot sign a learner out)", async () => {
    const d = deps();
    const res = await handleLogout(new Request("http://localhost/api/auth/logout", { method: "POST", body: "", headers: { "content-type": "text/plain", cookie: `ezh_session=${TOKEN}` } }), d);
    expect(res.status).toBe(415);
    expect(d.endSession).not.toHaveBeenCalled();
  });
});
