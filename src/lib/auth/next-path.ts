// Where to go after signing in (docs/plans/login-plan.md E): `/login?next=<path>`. Only a path of THIS app is ever used,
// so the sign-in page cannot be turned into a jump to another site (an open redirect). Pure and client-safe.
import { isApiPath } from "./public-paths";

const BASE = "http://ezh.invalid";
const MAX_LENGTH = 2048;
/** control characters, whitespace and the backslash (browsers read "\" as "/" in a URL, so "/\evil" is "//evil") */
const UNSAFE_CHAR = /[\u0000- \u007f- \\]/;
/** the same, percent-encoded (a decoder later on must not meet a control character either) */
const UNSAFE_ENCODED = /%(?:[01][0-9a-f]|7f)/i;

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
  return url.pathname + url.search;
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
