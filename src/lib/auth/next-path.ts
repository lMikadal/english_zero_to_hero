// Where to go after signing in (docs/plans/login-plan.md E): `/login?next=<path>`. Only a path of THIS app is ever used,
// so the sign-in page cannot be turned into a jump to another site (an open redirect). Pure and client-safe.
import { isApiPath } from "./public-paths";

const BASE = "http://ezh.invalid";
const MAX_LENGTH = 2048;
/** control characters, whitespace and the backslash (browsers read "\" as "/" in a URL, so "/\evil" is "//evil") */
const UNSAFE_CHAR = /[\u0000- \u007f- \\]/;
/** the same, percent-encoded, plus an encoded "/" or "\\" (a decoder further on must not meet them: "%2F%2F" can become "//") */
const UNSAFE_ENCODED = /%(?:[01][0-9a-f]|7f|2f|5c)/i;

/** A normalised path that is safe to hand to a browser: exactly one "/" first, no backslash, no control character. */
function isPlainPath(p: string): boolean {
  return p.startsWith("/") && !p.startsWith("//") && !UNSAFE_CHAR.test(p) && !UNSAFE_ENCODED.test(p);
}

/**
 * The path to open after signing in: `raw` if it is a path of this app (starts with one "/", no scheme, no host, no
 * backslash, no control character), else "/". Never /login itself (a loop) and never the API (not a page).
 */
export function safeNextPath(raw: string | readonly string[] | null | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_LENGTH) return "/";
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  if (UNSAFE_CHAR.test(value) || UNSAFE_ENCODED.test(value)) return "/";
  let url: URL;
  try {
    url = new URL(value, BASE);
  } catch {
    return "/";
  }
  if (url.origin !== BASE) return "/";
  if (url.pathname === "/login" || url.pathname.startsWith("/login/") || isApiPath(url.pathname)) return "/";
  // the NORMALISED result is what a browser gets: dot segments ("/.//evil", "/a/..//evil", "/%2e//evil") resolve to "//evil",
  // a protocol-relative address of another site (review 2026-12-14)
  const out = url.pathname + url.search;
  return isPlainPath(out) ? out : "/";
}

/**
 * The full address the sign-in page may load: `next` checked again (safeNextPath) and built against this page's own origin,
 * and refused unless it stays there. The browser code never hands anything else to location.replace.
 */
export function sameOriginHref(next: string, origin: string): string {
  const home = new URL("/", origin).href;
  let url: URL;
  try {
    url = new URL(safeNextPath(next), origin);
  } catch {
    return home;
  }
  return url.origin === new URL(origin).origin ? url.href : home;
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * True when this page was opened over plain http from another device (review 2026-12-14): the session cookie is Secure
 * there (src/lib/auth/cookie.ts), so the browser drops it and signing in would seem to bounce back to /login. Only this
 * machine's own loopback addresses work over http.
 */
export function needsHttpsForLogin(protocol: string, hostname: string): boolean {
  return protocol === "http:" && !LOOPBACK.has(hostname.toLowerCase());
}

/** /login?next=<the page asked for>, without Next's RSC marker; just /login for home or a page that cannot be a next. */
export function loginPathFor(url: URL): string {
  const params = new URLSearchParams(url.search);
  params.delete("_rsc");
  const query = params.toString();
  const next = url.pathname + (query ? `?${query}` : "");
  if (next === "/" || safeNextPath(next) !== next) return "/login";
  return `/login?next=${encodeURIComponent(next)}`;
}
