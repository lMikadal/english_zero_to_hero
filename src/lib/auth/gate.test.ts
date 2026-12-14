// @vitest-environment node
// The sign-in gate of src/proxy.ts (docs/plans/login-plan.md E, branch 1 of the spike: the proxy checks the session in the
// database for every page and API request; public paths and build files skip it).
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { FORWARDED_HEADER, PEER_HEADER, PROXY_HEADER } from "@/lib/access/client-ip";
import { AuthStoreError } from "./errors";
import { gate, GATE_HEADER, type GateDeps } from "./gate";

const TOKEN = "t".repeat(43);
const NOW = new Date("2026-12-14T03:00:00Z");
const DIRECT = { [PEER_HEADER]: "172.18.0.1", [FORWARDED_HEADER]: "", [PROXY_HEADER]: "" };
const VIA_SERVE = { [PEER_HEADER]: "172.18.0.1", [FORWARDED_HEADER]: "100.101.102.103", [PROXY_HEADER]: "x-forwarded-for" };

const req = (p: string, o: { cookie?: string; headers?: Record<string, string>; method?: string } = {}) =>
  new NextRequest(`http://localhost:3000${p}`, { method: o.method ?? "GET", headers: { ...DIRECT, ...(o.cookie ? { cookie: o.cookie } : {}), ...o.headers } });

function deps(over: Partial<GateDeps> = {}): GateDeps & { readSession: ReturnType<typeof vi.fn> } {
  const readSession = vi.fn(async (token: string) => (token === TOKEN ? { userId: "local", expiresAt: new Date(NOW.getTime() + 1000), renewed: false } : null));
  return { readSession, now: () => NOW, env: {}, logDenied: () => {}, ...over } as GateDeps & { readSession: ReturnType<typeof vi.fn> };
}

const passed = (res: Response) => res.headers.get("x-middleware-next") === "1";
/** the request header the gate set for the page (NextResponse.next({ request: { headers } })) */
const forwarded = (res: Response, name: string) => res.headers.get(`x-middleware-request-${name}`);

describe("gate: signed out", () => {
  it("a page redirects (307) to /login with the page as next, no-store, without touching the database", async () => {
    const d = deps();
    const res = await gate(req("/day/3"), d);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toMatch(/\/login\?next=%2Fday%2F3$/);
    // Next's proxy runtime parses the Location of a proxy response as an absolute URL and answers 500 ("Invalid URL") for a
    // bare path: seen in the dev server, 2026-12-14. Same origin as the request, so Next sends it on as a relative path.
    expect(new URL(res.headers.get("location") ?? "").origin).toBe(req("/day/3").nextUrl.origin);
    expect(() => new URL(res.headers.get("location") ?? "")).not.toThrow();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(d.readSession).not.toHaveBeenCalled();
  });
  it("the home page redirects to /login with no next", async () => {
    const res = await gate(req("/"), deps());
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toMatch(/\/login$/);
  });
  it("an RSC payload of a page redirects too (the router does a full load of /login)", async () => {
    const res = await gate(req("/practice?_rsc=abc", { headers: { rsc: "1" } }), deps());
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toMatch(/\/login\?next=%2Fpractice$/);
  });
  it.each(["GET", "POST", "PUT", "DELETE"])("an API call (%s) is 401 JSON signed_out, no-store, never a redirect", async (method) => {
    const res = await gate(req("/api/attempts", { method }), deps());
    expect(res.status).toBe(401);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ error: "signed_out" });
  });
  it("logout without a session is 401 too (the page treats it as signed out)", async () => {
    expect((await gate(req("/api/auth/logout", { method: "POST" }), deps())).status).toBe(401);
  });
  it.each(["ezh_session=", "ezh_session=short", `ezh_session=${"x".repeat(44)}`, `other=${TOKEN}`])("a cookie that is not a token (%s) is signed out without a database read", async (cookie) => {
    const d = deps();
    expect((await gate(req("/settings", { cookie }), d)).status).toBe(307);
    expect(d.readSession).not.toHaveBeenCalled();
  });
  it("an unknown, expired or deleted session is signed out, and the stale cookie is cleared", async () => {
    const d = deps();
    const other = "u".repeat(43);
    const page = await gate(req("/settings", { cookie: `ezh_session=${other}` }), d);
    expect(page.status).toBe(307);
    expect(page.headers.get("set-cookie")).toMatch(/^ezh_session=; Path=\/; Max-Age=0; HttpOnly; SameSite=Lax/);
    const api = await gate(req("/api/attempts", { cookie: `ezh_session=${other}`, method: "POST" }), d);
    expect(api.status).toBe(401);
    expect(api.headers.get("set-cookie")).toMatch(/^ezh_session=;/);
    expect(d.readSession).toHaveBeenCalledWith(other, NOW);
  });
});

describe("gate: public paths", () => {
  it.each(["/login", "/login?next=%2Fday%2F1", "/api/health", "/sw.js", "/~offline", "/manifest.webmanifest", "/icon", "/apple-icon", "/icons/icon-192.png", "/_next/static/chunks/a.js"])(
    "%s passes without a session and without a database read",
    async (p) => {
      const d = deps();
      const res = await gate(req(p), d);
      expect(passed(res)).toBe(true);
      expect(d.readSession).not.toHaveBeenCalled();
    },
  );
  it("POST /api/auth/login passes", async () => {
    expect(passed(await gate(req("/api/auth/login", { method: "POST" }), deps()))).toBe(true);
  });
  it("a public page is marked for the root layout (no learner, no database), a signed-in page is not", async () => {
    expect(forwarded(await gate(req("/login"), deps()), GATE_HEADER)).toBe("public");
    expect(forwarded(await gate(req("/~offline"), deps()), GATE_HEADER)).toBe("public");
    const signed = await gate(req("/settings", { cookie: `ezh_session=${TOKEN}` }), deps());
    expect(passed(signed)).toBe(true);
    expect(forwarded(signed, GATE_HEADER)).toBe("signed-in");
  });
  it("build files under /_next/ pass with the request untouched (no marker, no rewritten headers)", async () => {
    // Rewriting the request headers of /_next/ requests sent the dev server's pages into an endless reload (seen in the
    // browser, 2026-12-14: about five loads a second, so nothing could be typed on /login). Nothing under /_next/ reads
    // the marker, and a marker sent by a client never gets here (peer-stamp strips every x-ezh-* header).
    const built = await gate(req("/_next/static/chunks/app.js"), deps());
    expect(passed(built)).toBe(true);
    expect(forwarded(built, GATE_HEADER)).toBeNull();
    expect(built.headers.get("x-middleware-override-headers")).toBeNull();
    const signed = await gate(req("/_next/image?url=%2Fa.png&w=64&q=75", { cookie: `ezh_session=${TOKEN}` }), deps());
    expect(passed(signed)).toBe(true);
    expect(signed.headers.get("x-middleware-override-headers")).toBeNull();
    // a page still gets its marker
    expect(forwarded(await gate(req("/login"), deps()), GATE_HEADER)).toBe("public");
  });

  it("public paths still pass even when a session cookie is present (no database read)", async () => {
    const d = deps();
    expect(passed(await gate(req("/login", { cookie: `ezh_session=${TOKEN}` }), d))).toBe(true);
    expect(d.readSession).not.toHaveBeenCalled();
  });
  it.each(["/_next/static/../../api/attempts", "/_next/static/%2e%2e/%2e%2e/api/attempts", "/api/health/../attempts"])("%s does not slip through as public", async (p) => {
    const res = await gate(req(p, { method: "POST" }), deps());
    expect(res.status).toBe(401);
  });
});

describe("gate: signed in", () => {
  it("passes a page and an API call with a live session", async () => {
    for (const p of ["/", "/day/1", "/settings", "/api/attempts", "/api/auth/logout"]) {
      const res = await gate(req(p, { cookie: `theme=dark; ezh_session=${TOKEN}` }), deps());
      expect(passed(res), p).toBe(true);
      expect(res.headers.get("set-cookie"), p).toBeNull();
    }
  });
  it("renews the cookie when the session was renewed (once a day): Max-Age 365 days, no Secure on a direct request", async () => {
    const expiresAt = new Date(NOW.getTime() + 365 * 86_400_000);
    const d = deps({ readSession: vi.fn(async () => ({ userId: "local", expiresAt, renewed: true })) });
    const res = await gate(req("/", { cookie: `ezh_session=${TOKEN}` }), d);
    expect(passed(res)).toBe(true);
    expect(res.headers.get("set-cookie")).toBe(`ezh_session=${TOKEN}; Path=/; Max-Age=${365 * 86_400}; HttpOnly; SameSite=Lax`);
  });
  it("the renewed cookie is Secure through tailscale serve", async () => {
    const expiresAt = new Date(NOW.getTime() + 365 * 86_400_000);
    const d = deps({ readSession: vi.fn(async () => ({ userId: "local", expiresAt, renewed: true })) });
    const res = await gate(req("/", { cookie: `ezh_session=${TOKEN}`, headers: VIA_SERVE }), d);
    expect(res.headers.get("set-cookie")).toMatch(/; Secure$/);
  });
  it("a gate marker sent by the client is replaced, never believed", async () => {
    const res = await gate(req("/settings", { cookie: `ezh_session=${TOKEN}`, headers: { [GATE_HEADER]: "public" } }), deps());
    expect(forwarded(res, GATE_HEADER)).toBe("signed-in");
  });
});

describe("gate: the database cannot be reached (fail closed, never open, never a loop)", () => {
  const down = () => deps({ readSession: vi.fn(async () => Promise.reject(new AuthStoreError("read session", "ECONNREFUSED"))) });
  it("a page gets the Thai 'cannot reach the database' page (503, no-store) with a retry of the same address", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await gate(req("/day/3?x=1", { cookie: `ezh_session=${TOKEN}` }), down());
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
    expect(res.headers.get("location")).toBeNull();
    const body = await res.text();
    expect(body).toContain("เชื่อมต่อฐานข้อมูลไม่ได้");
    expect(body).toContain("ลองใหม่");
    expect(body).toContain('href="/day/3?x=1"');
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
  it("the retry link cannot be turned into markup or another site", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const body = await (await gate(req('/words?q="><script>', { cookie: `ezh_session=${TOKEN}` }), down())).text();
    expect(body).not.toContain("<script>");
    vi.restoreAllMocks();
  });
  it("an API call gets 503 database_unavailable (the offline queue retries it)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await gate(req("/api/attempts", { cookie: `ezh_session=${TOKEN}`, method: "POST" }), down());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "database_unavailable" });
    vi.restoreAllMocks();
  });
  it("any other failure of the session read is also closed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ readSession: vi.fn(async () => Promise.reject(new Error("boom"))) });
    expect((await gate(req("/", { cookie: `ezh_session=${TOKEN}` }), d)).status).toBe(503);
    expect((await gate(req("/api/reviews", { cookie: `ezh_session=${TOKEN}`, method: "POST" }), d)).status).toBe(503);
    vi.restoreAllMocks();
  });
});

describe("gate: the device allow-list comes first", () => {
  it("an unlisted device gets 403 on public and protected paths alike, before any session read", async () => {
    const d = deps({ env: { ALLOWED_IPS: "100.101.102.103" } });
    for (const p of ["/login", "/api/auth/login", "/", "/api/attempts", "/_next/static/a.js"]) {
      const res = await gate(req(p, { cookie: `ezh_session=${TOKEN}`, headers: { [FORWARDED_HEADER]: "100.200.1.1", [PROXY_HEADER]: "x-forwarded-for" } }), d);
      expect(res.status, p).toBe(403);
    }
    expect(d.readSession).not.toHaveBeenCalled();
  });
  it("a listed device still has to sign in", async () => {
    const d = deps({ env: { ALLOWED_IPS: "100.101.102.103" } });
    expect((await gate(req("/", { headers: VIA_SERVE }), d)).status).toBe(307);
    expect(passed(await gate(req("/", { headers: VIA_SERVE, cookie: `ezh_session=${TOKEN}` }), d))).toBe(true);
  });
});
