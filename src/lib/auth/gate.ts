// The sign-in gate of src/proxy.ts (docs/plans/login-plan.md E, branch 1 of the spike in PR 1: the proxy reads the session
// from the database). In order, for EVERY request:
//   1. the device allow-list (unchanged): not allowed = the 403 page;
//   2. a public path (src/lib/auth/public-paths.ts): passes, no database read, marked `x-ezh-gate: public` for the root layout;
//   3. anything else needs a live session: the ezh_session cookie, looked up by its hash.
//      no session: the API = 401 JSON { error: "signed_out" } (the offline queue pauses and keeps its items); a page or an
//      RSC payload = 307 to /login?next=<the page> (the service worker never stores a redirect);
//      a live session: passes, marked `x-ezh-gate: signed-in`; when the session was renewed (at most once a day) the
//      response carries the cookie again with the new Max-Age (sliding 365 days, plan M1);
//      the database cannot be reached: CLOSED, never open: a page gets the Thai "cannot reach the database" page (503, a
//      retry of the same address, no redirect, so no loop), the API 503 { error: "database_unavailable" } (the queue retries).
// getCurrentUserId() checks the session again in the page or route (the second layer). Identity never travels in a header:
// the marker only tells the root layout whether to look the learner up at all.
import { NextResponse, type NextRequest } from "next/server";
import { checkAccess, forbiddenHtml, type AccessEnv } from "@/lib/access/guard";
import { clearedSessionCookie, cookieSecure, sessionCookie } from "./cookie";
import { loginPathFor } from "./next-path";
import { isApiPath, isPublicPath } from "./public-paths";
import { isWellFormedToken, SESSION_COOKIE, type LiveSession } from "./session";

/** Request header set by the gate for the page: "public" or "signed-in". Clients cannot set it (peer-stamp drops x-ezh-*; the gate overwrites it). */
export const GATE_HEADER = "x-ezh-gate";

export type GateDeps = {
  readSession(token: string, now: Date): Promise<LiveSession | null>;
  now(): Date;
  env: AccessEnv;
  logDenied(ip: string | null, path: string): void;
};

const NO_STORE = "no-store";

function pass(request: NextRequest, mark: "public" | "signed-in"): NextResponse {
  // Next's own files (build chunks, images, the dev server's hot-reload channel): passed on untouched. Rewriting their
  // request headers made every page of the dev server reload without end, and nothing under /_next/ reads the marker.
  if (request.nextUrl.pathname.startsWith("/_next/")) return NextResponse.next();
  const headers = new Headers(request.headers);
  headers.set(GATE_HEADER, mark);
  return NextResponse.next({ request: { headers } });
}

function signedOut(request: NextRequest, staleCookie: boolean, secure: boolean): NextResponse {
  const res = isApiPath(request.nextUrl.pathname)
    ? NextResponse.json({ error: "signed_out" }, { status: 401 })
    : // absolute, same origin: Next's proxy runtime parses this header as a URL (a bare path is a 500 "Invalid URL") and sends a
      // same-host target on to the browser as a relative path
      new NextResponse(null, { status: 307, headers: { location: new URL(loginPathFor(request.nextUrl), request.nextUrl).toString() } });
  res.headers.set("cache-control", NO_STORE);
  if (staleCookie) res.headers.append("set-cookie", clearedSessionCookie(secure));
  return res;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The page shown when the session cannot be checked because the database is down (the same words as DbErrorScreen). A
 * standalone page like the 403 one: the proxy cannot render React. `retry` is this request's own path (same origin).
 */
export function databaseDownHtml(retry: string): string {
  return `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>English Zero to Hero</title>
<style>
:root{color-scheme:light dark}
body{margin:0;padding:48px 20px;font:16px/1.6 system-ui,sans-serif;background:Canvas;color:CanvasText}
main{max-width:28rem;margin:0 auto;display:flex;flex-direction:column;gap:16px}
a{display:flex;min-height:48px;align-items:center;justify-content:center;border:1px solid;border-radius:12px;color:inherit;text-decoration:none;font-size:15px}
</style>
</head>
<body>
<main>
<p role="alert">เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง</p>
<a href="${escapeHtml(retry)}">ลองใหม่</a>
</main>
</body>
</html>
`;
}

function databaseDown(request: NextRequest, err: unknown): NextResponse {
  console.error("[gate] cannot check the session:", err instanceof Error ? `${err.name}: ${err.message}` : typeof err);
  if (isApiPath(request.nextUrl.pathname)) {
    return NextResponse.json({ error: "database_unavailable" }, { status: 503, headers: { "cache-control": NO_STORE } });
  }
  const retry = request.nextUrl.pathname + request.nextUrl.search;
  return new NextResponse(databaseDownHtml(retry), { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": NO_STORE } });
}

export async function gate(request: NextRequest, deps: GateDeps): Promise<NextResponse> {
  const decision = checkAccess(request.headers, deps.env);
  if (!decision.allowed) {
    deps.logDenied(decision.ip, request.nextUrl.pathname);
    return new NextResponse(forbiddenHtml(decision.ip), {
      status: 403,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": NO_STORE },
    });
  }
  if (isPublicPath(request.nextUrl.pathname)) return pass(request, "public");

  const secure = cookieSecure(request.headers, deps.env);
  const raw = request.cookies.get(SESSION_COOKIE)?.value;
  if (!isWellFormedToken(raw)) return signedOut(request, false, secure);
  const now = deps.now();
  let session: LiveSession | null;
  try {
    session = await deps.readSession(raw, now);
  } catch (err) {
    return databaseDown(request, err);
  }
  if (session === null) return signedOut(request, true, secure);
  const res = pass(request, "signed-in");
  if (session.renewed) res.headers.append("set-cookie", sessionCookie(raw, session.expiresAt, now, secure));
  return res;
}
