// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { NotSignedInError } from "@/lib/auth/errors";
import { MAX_BODY_BYTES, readJsonBody, runJsonRoute } from "./route";

// every request from a page carries the page's learner (src/lib/api-client/api-fetch.ts); since login is enforced a request
// without one is refused (plan L.3), so the default here is a page's request
const req = (body: BodyInit, headers: Record<string, string> = { "content-type": "application/json", "learner-claim": "local" }) =>
  new Request("http://localhost/api/x", { method: "POST", body, headers });

const okHandler = vi.fn(async (body: unknown) => ({ status: 200 as const, body: { echo: body } }));
const deps = (over: Partial<Parameters<typeof runJsonRoute>[2]> = {}) => ({
  getUserId: vi.fn(async () => "local"),
  getDb: vi.fn(() => ({}) as never),
  now: () => new Date("2026-11-25T10:00:00Z"),
  ...over,
});
const spec = { validate: (b: unknown) => typeof b === "object" && b !== null && "ok" in b, handler: okHandler };

afterEach(() => {
  vi.restoreAllMocks();
  okHandler.mockClear();
});

describe("runJsonRoute", () => {
  it("passes a valid JSON body to the handler and returns its status with no-store", async () => {
    const d = deps();
    const res = await runJsonRoute(req('{"ok":1}'), spec, d);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ echo: { ok: 1 } });
    expect(okHandler).toHaveBeenCalledWith({ ok: 1 }, { db: expect.anything(), userId: "local", now: new Date("2026-11-25T10:00:00Z") });
  });

  it("accepts a charset parameter and upper case on the content type", async () => {
    expect((await runJsonRoute(req('{"ok":1}', { "content-type": "Application/JSON; charset=utf-8", "learner-claim": "local" }), spec, deps())).status).toBe(200);
  });

  it.each([undefined, "text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", "application/jsonp"])(
    "415 for content type %s, before reading the body or touching the database",
    async (ct) => {
      const d = deps();
      const res = await runJsonRoute(req('{"ok":1}', ct ? { "content-type": ct } : {}), spec, d);
      expect(res.status).toBe(415);
      expect(await res.json()).toEqual({ error: "unsupported_media_type" });
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(d.getUserId).not.toHaveBeenCalled();
    },
  );

  it("413 when Content-Length is over 1 MB", async () => {
    const d = deps();
    const res = await runJsonRoute(req("{}", { "content-type": "application/json", "content-length": String(MAX_BODY_BYTES + 1) }), spec, d);
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "payload_too_large" });
    expect(d.getUserId).not.toHaveBeenCalled();
  });

  it("413 while reading when the body is over 1 MB and Content-Length is missing or wrong", async () => {
    const big = JSON.stringify({ ok: "x".repeat(2 * 1024 * 1024) });
    const res = await runJsonRoute(req(big), spec, deps());
    expect(res.status).toBe(413);
    const lie = await runJsonRoute(req(big, { "content-type": "application/json", "content-length": "10" }), spec, deps());
    expect(lie.status).toBe(413);
  });

  it("400 for unparseable JSON", async () => {
    const res = await runJsonRoute(req("{nope"), spec, deps());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_json" });
  });

  it("400 for an invalid body without touching the database", async () => {
    const d = deps();
    const res = await runJsonRoute(req("{}"), spec, d);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body" });
    expect(d.getUserId).not.toHaveBeenCalled();
    expect(d.getDb).not.toHaveBeenCalled();
  });

  it("500 { error: 'internal' } when the handler throws, and logs the real error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await runJsonRoute(req('{"ok":1}'), { ...spec, handler: async () => { throw new Error("boom"); } }, deps());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(log).toHaveBeenCalled();
  });

  it("503 { error: 'database_unavailable' } when the database cannot be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = Object.assign(new Error("Failed query"), { cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) });
    const res = await runJsonRoute(req('{"ok":1}'), spec, deps({ getUserId: async () => { throw down; } }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "database_unavailable" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("500 when the database dependency itself fails to be created", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await runJsonRoute(req('{"ok":1}'), spec, deps({ getDb: () => { throw new Error("DATABASE_URL is not set"); } }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal" });
  });

  it("adds the handler's extra headers (Retry-After), but Cache-Control is always no-store", async () => {
    const handler = async () => ({ status: 429 as const, body: { ok: false }, headers: { "Retry-After": "40", "Cache-Control": "max-age=60" } });
    const res = await runJsonRoute(req('{"ok":1}'), { ...spec, handler }, deps());
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("40");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

// docs/plans/login-plan.md F.2: the page sends `learner-claim: <id>` (src/lib/api-client/api-fetch.ts) and THIS wrapper is
// the one place that compares it with getCurrentUserId(). The claim is not authentication: who the request is for always
// comes from getCurrentUserId(); a claim can only make the server refuse (never accept, never change the user).
describe("runJsonRoute: learner-claim", () => {
  const claimed = (claim: string) => req('{"ok":1}', { "content-type": "application/json", "learner-claim": claim });

  it("a claim equal to the current user passes; the handler gets the user from getCurrentUserId, not from the claim", async () => {
    const res = await runJsonRoute(claimed("local"), spec, deps());
    expect(res.status).toBe(200);
    expect(okHandler).toHaveBeenCalledWith({ ok: 1 }, expect.objectContaining({ userId: "local" }));
  });

  it("a claim for another learner: 401 { error: 'wrong_learner' }, no-store, the handler never runs", async () => {
    for (const claim of ["b2c1", "", "LOCAL", "local2"]) {
      okHandler.mockClear();
      const res = await runJsonRoute(claimed(claim), spec, deps());
      expect(res.status, JSON.stringify(claim)).toBe(401); // 401: every build of the queue pauses on it and never drops (http-sink.ts)
      expect(await res.json()).toEqual({ error: "wrong_learner" });
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(okHandler).not.toHaveBeenCalled();
    }
  });

  it("no claim (a page of a build before the claim existed, curl): 401 wrong_learner since login is enforced (plan L.3)", async () => {
    // 401, not 400: the queue of an old page pauses and keeps its items; they go out with a claim once the page reloads
    const res = await runJsonRoute(req('{"ok":1}', { "content-type": "application/json" }), spec, deps());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "wrong_learner" });
    expect(okHandler).not.toHaveBeenCalled();
  });

  it("the claim cannot pick the user: a claim naming someone else never reaches a handler as that user", async () => {
    const d = deps({ getUserId: vi.fn(async () => "a1") });
    expect((await runJsonRoute(claimed("b2c1"), spec, d)).status).toBe(401);
    expect((await runJsonRoute(claimed("a1"), spec, d)).status).toBe(200);
    expect(okHandler).toHaveBeenLastCalledWith({ ok: 1 }, expect.objectContaining({ userId: "a1" }));
  });

  it("is compared after the body is validated (a bad body is still a 400 without touching the database)", async () => {
    const d = deps();
    const res = await runJsonRoute(req("{}", { "content-type": "application/json", "learner-claim": "b2c1" }), spec, d);
    expect(res.status).toBe(400);
    expect(d.getUserId).not.toHaveBeenCalled();
  });
});

// docs/plans/login-plan.md E: getCurrentUserId() throws NotSignedInError when the cookie has no live session (the proxy already
// answers 401 before a route runs; this is the second layer, e.g. a session deleted between the proxy and the handler).
describe("runJsonRoute: not signed in", () => {
  it("NotSignedInError is 401 { error: 'signed_out' }, no-store, not logged as a failure, handler never runs", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await runJsonRoute(req('{"ok":1}'), spec, deps({ getUserId: async () => { throw new NotSignedInError(); } }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "signed_out" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(okHandler).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
  it("is checked before the claim: a signed-out request with no claim is signed_out", async () => {
    const res = await runJsonRoute(req('{"ok":1}', { "content-type": "application/json" }), spec, deps({ getUserId: async () => { throw new NotSignedInError(); } }));
    expect(await res.json()).toEqual({ error: "signed_out" });
  });
});

describe("readJsonBody (shared by runJsonRoute and the sign-in routes)", () => {
  it("returns the parsed body, or the same 415 / 413 / 400 answers", async () => {
    const ok = await readJsonBody(req('{"a":1}'), () => true);
    expect(ok).toEqual({ ok: true, body: { a: 1 } });
    const bad = await readJsonBody(req("{x"), () => true);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.response.status).toBe(400);
    const type = await readJsonBody(req("{}", { "content-type": "text/plain" }), () => true);
    if (!type.ok) expect(type.response.status).toBe(415);
    const invalid = await readJsonBody(req("{}"), () => false);
    if (!invalid.ok) expect(await invalid.response.json()).toEqual({ error: "invalid_body" });
  });
});
