// @vitest-environment node
// Which requests the service worker touches, and how (docs/ARCHITECTURE.md 3.2). Everything not listed is left to the network.
import { describe, expect, it } from "vitest";
import { strategyFor, type RequestLike } from "./strategy";

const ORIGIN = "https://ezh.example.ts.net";
const req = (path: string, o: { method?: string; mode?: string; headers?: Record<string, string>; origin?: string } = {}): RequestLike => ({
  method: o.method ?? "GET",
  url: new URL(path, o.origin ?? ORIGIN).href,
  mode: o.mode ?? "cors",
  headers: new Headers(o.headers ?? {}),
});

describe("strategyFor", () => {
  it("never handles a request that is not GET", () => {
    expect(strategyFor(req("/day/2", { method: "POST", mode: "navigate" }), ORIGIN)).toBe("none");
    expect(strategyFor(req("/_next/static/chunks/a.js", { method: "HEAD" }), ORIGIN)).toBe("none");
  });

  it("never handles the API, even as a navigation or with RSC headers (the app's own queue retries answers)", () => {
    expect(strategyFor(req("/api/health"), ORIGIN)).toBe("none");
    expect(strategyFor(req("/api/attempts", { method: "POST" }), ORIGIN)).toBe("none");
    expect(strategyFor(req("/api/health", { mode: "navigate" }), ORIGIN)).toBe("none");
    expect(strategyFor(req("/api/x?_rsc=1", { headers: { RSC: "1" } }), ORIGIN)).toBe("none");
    expect(strategyFor(req("/api", { mode: "navigate" }), ORIGIN)).toBe("none");
  });

  it("never handles another origin or the worker script itself", () => {
    expect(strategyFor(req("/_next/static/chunks/a.js", { origin: "https://cdn.example.com" }), ORIGIN)).toBe("none");
    expect(strategyFor(req("/", { mode: "navigate", origin: "https://other.example.com" }), ORIGIN)).toBe("none");
    expect(strategyFor(req("/sw.js"), ORIGIN)).toBe("none");
  });

  it("serves hashed build files, the manifest and the icons cache-first", () => {
    for (const p of ["/_next/static/chunks/0a1b.js", "/_next/static/media/inter.woff2", "/_next/static/css/x.css", "/manifest.webmanifest", "/icon?3f2a", "/apple-icon?9c", "/icons/icon-192.png"]) {
      expect(strategyFor(req(p), ORIGIN), p).toBe("cache-first");
    }
  });

  it("treats page navigations as network-first pages, including the offline page", () => {
    expect(strategyFor(req("/", { mode: "navigate" }), ORIGIN)).toBe("page");
    expect(strategyFor(req("/day/2?skill=reading", { mode: "navigate" }), ORIGIN)).toBe("page");
    expect(strategyFor(req("/~offline", { mode: "navigate" }), ORIGIN)).toBe("page");
  });

  // docs/plans/login-plan.md I: the sign-in page is never stored (a stored copy could show the first-run screen or an old
  // form after the account exists, and the next page load after sign-in must come from the server)
  it("never handles the sign-in page, as a navigation or as a payload", () => {
    expect(strategyFor(req("/login", { mode: "navigate" }), ORIGIN)).toBe("none");
    expect(strategyFor(req("/login?next=%2Fday%2F2", { mode: "navigate" }), ORIGIN)).toBe("none");
    expect(strategyFor(req("/login?_rsc=a", { headers: { RSC: "1" } }), ORIGIN)).toBe("none");
    expect(strategyFor(req("/loginx", { mode: "navigate" }), ORIGIN)).toBe("page");
  });

  it("recognises Next's client-side navigation payloads by the RSC header or the _rsc query", () => {
    expect(strategyFor(req("/day/2?_rsc=abc12", { headers: { RSC: "1", "Next-Router-State-Tree": "x" } }), ORIGIN)).toBe("rsc");
    expect(strategyFor(req("/practice", { headers: { rsc: "1" } }), ORIGIN)).toBe("rsc");
    expect(strategyFor(req("/practice?_rsc=zz"), ORIGIN)).toBe("rsc");
  });

  it("leaves everything else to the network", () => {
    for (const p of ["/day/2", "/favicon.ico", "/audio/abc.mp3", "/robots.txt", "/_next/image?url=x", "/_next/data/x.json"]) {
      expect(strategyFor(req(p), ORIGIN), p).toBe("none");
    }
  });
});
