// @vitest-environment node
// The machine check of docs/plans/login-plan.md E: EVERY page and route handler under src/app, found on disk (not from a
// list someone has to keep), is asked for through the real proxy() with no session cookie. A page must answer 307 to /login,
// an API route 401, unless it is in the public list written HERE (on purpose a second copy, not an import of
// src/lib/auth/public-paths.ts: changing what is public must change both, so it cannot happen by accident).
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "./proxy";

const APP = path.join(__dirname, "app");

/** Public on purpose, with the reason (plan E). Everything else must need a session. */
const PUBLIC: Record<string, string> = {
  "/login": "the sign-in page itself",
  "/api/auth/login": "signing in",
  "/api/health": "docker healthcheck, smoke and access checks; touches no database",
  "/sw.js": "the browser checks for a new worker on its own, without a session; no learner data",
  "/~offline": "precached by the worker at install; no database",
  "/icons/icon-192.png": "manifest icon (home screen install)",
  "/icons/icon-512.png": "manifest icon",
  "/icons/maskable-512.png": "manifest icon",
  "/icon": "favicon",
  "/apple-icon": "iOS home screen icon",
  "/manifest.webmanifest": "the PWA manifest",
};

const SAMPLE: Record<string, string> = { "[day]": "1", "[n]": "30", "[id]": "v-cat" };

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

/** Example URLs of every page.tsx and route.ts (plus the metadata routes icon, apple-icon, manifest). */
function urlsOnDisk(): { url: string; kind: "page" | "route" }[] {
  const out: { url: string; kind: "page" | "route" }[] = [];
  for (const file of walk(APP)) {
    const rel = path.relative(APP, file).split(path.sep);
    const name = rel.pop()!;
    const kind = name === "page.tsx" ? "page" : name === "route.ts" ? "route" : null;
    const segs = rel.filter((s) => !/^\(.+\)$/.test(s));
    if (kind) {
      if (segs.includes("[file]")) {
        for (const f of ["icon-192.png", "icon-512.png", "maskable-512.png"]) out.push({ url: "/" + segs.map((s) => (s === "[file]" ? f : s)).join("/"), kind });
        continue;
      }
      out.push({ url: "/" + segs.map((s) => SAMPLE[s] ?? (s.startsWith("[") ? "x" : s)).join("/"), kind });
    } else if (rel.length === 0 && ["icon.tsx", "apple-icon.tsx"].includes(name)) out.push({ url: "/" + name.replace(".tsx", ""), kind: "route" });
    else if (rel.length === 0 && name === "manifest.ts") out.push({ url: "/manifest.webmanifest", kind: "route" });
  }
  return out;
}

const urls = urlsOnDisk();

describe("every page and route needs a session unless it is listed as public here", () => {
  it("finds the app's pages and routes (the walk works)", () => {
    const found = urls.map((u) => u.url);
    for (const u of ["/", "/day/1", "/settings", "/login", "/api/attempts", "/api/auth/logout", "/api/auth/login", "/install", "/today", "/~offline", "/sw.js"]) expect(found).toContain(u);
    expect(urls.length).toBeGreaterThan(35);
  });

  it.each(urls.map((u) => [u.url, u.kind] as const))("%s (%s) with no cookie", async (url, kind) => {
    const methods = kind === "route" && url.startsWith("/api/") ? ["GET", "POST"] : ["GET"];
    for (const method of methods) {
      const res = await proxy(new NextRequest(`http://localhost:3000${url}`, { method, headers: { "x-ezh-peer": "127.0.0.1" } }));
      if (url in PUBLIC) {
        expect(res.headers.get("x-middleware-next"), `${url} is public: ${PUBLIC[url]}`).toBe("1");
      } else if (url.startsWith("/api/")) {
        expect(res.status, `${method} ${url} must be 401 without a session`).toBe(401);
        expect(await res.json()).toEqual({ error: "signed_out" });
      } else {
        expect(res.status, `${url} must redirect to /login without a session`).toBe(307);
        expect(res.headers.get("location")).toMatch(/\/login(\?next=|$)/);
      }
    }
  });

  it("every public entry here exists on disk (a stale entry would hide a new protected page with the same address)", () => {
    const found = new Set(urls.map((u) => u.url));
    for (const p of Object.keys(PUBLIC)) expect(found.has(p), p).toBe(true);
  });

  it.each(["/loginx", "/login/x", "/api/healthz", "/api/auth/loginx", "/_next/static/../api/attempts", "/api/health/../reviews", "/%6Cogin", "/sw.js/x", "/~offline/x"])(
    "look-alike %s is not public",
    async (url) => {
      const res = await proxy(new NextRequest(`http://localhost:3000${url}`, { headers: { "x-ezh-peer": "127.0.0.1" } }));
      expect(res.headers.get("x-middleware-next")).toBeNull();
      expect([307, 401]).toContain(res.status);
    },
  );
});
