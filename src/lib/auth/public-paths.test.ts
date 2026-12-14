// The paths anyone may reach without signing in (docs/plans/login-plan.md E). The list is short on purpose: everything it
// does not name needs a session, so a new page or route is protected without anyone remembering to protect it.
import { describe, expect, it } from "vitest";
import { isApiPath, isPublicPath, PUBLIC_PATHS, PUBLIC_PREFIXES } from "./public-paths";

describe("isPublicPath", () => {
  it.each([
    "/login",
    "/api/auth/login",
    "/api/health",
    "/sw.js",
    "/~offline",
    "/manifest.webmanifest",
    "/icon",
    "/apple-icon",
    "/icons/icon-192.png",
    "/icons/maskable-512.png",
    "/_next/static/chunks/main.js",
    "/_next/static/css/app.css",
    "/_next/static/media/font.woff2",
  ])("%s is public", (p) => {
    expect(isPublicPath(p)).toBe(true);
  });

  it.each([
    "/",
    "/today",
    "/day/1",
    "/practice",
    "/progress",
    "/settings",
    "/install", // no learner data, but nothing needs it before signing in: kept closed (plan E)
    "/review",
    "/words/v-cat",
    "/api/attempts",
    "/api/auth/logout",
    "/api/auth",
    "/api/auth/",
    "/api/auth/login/x",
    "/api/healthz",
    "/api/health/x",
    "/loginx",
    "/login/",
    "/login/x",
    "/logins",
    "/sw.jsx",
    "/~offlinex",
    "/icons",
    "/iconx",
    "/_next/static",
    "/_next/staticx/a.js",
    "/_next/image",
    "/_next/data/x.json",
    "/favicon.ico",
    "/does/not/exist",
    "",
    "LOGIN",
    "/LOGIN",
  ])("%s is NOT public", (p) => {
    expect(isPublicPath(p)).toBe(false);
  });

  it("the lists are exactly what the plan and this PR name (a change here is a decision, not a refactor)", () => {
    expect([...PUBLIC_PATHS].sort()).toEqual(["/api/auth/login", "/api/health", "/apple-icon", "/icon", "/login", "/manifest.webmanifest", "/sw.js", "/~offline"]);
    expect([...PUBLIC_PREFIXES].sort()).toEqual(["/_next/static/", "/icons/"]);
  });
});

describe("isApiPath", () => {
  it.each(["/api", "/api/", "/api/attempts", "/api/auth/logout"])("%s is the API", (p) => expect(isApiPath(p)).toBe(true));
  it.each(["/", "/apix", "/day/1", "/_next/static/api/x.js"])("%s is not", (p) => expect(isApiPath(p)).toBe(false));
});
