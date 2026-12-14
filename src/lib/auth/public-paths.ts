// The paths anyone may reach WITHOUT signing in (docs/plans/login-plan.md E). Everything not named here needs a live
// session, so a page or route added later is protected without anyone having to remember it. Keep this list as short as
// possible; src/proxy.auth.test.ts walks every page and route on disk and keeps its own copy of the list, so a change here
// must be made there too, on purpose. Pure and client-safe (no imports): src/proxy.ts and the tests use it.

/** Exact paths. The reason for each is its evidence: */
export const PUBLIC_PATHS: ReadonlySet<string> = new Set([
  "/login", // the sign-in page (and the first-run screen) must open before signing in
  "/api/auth/login", // signing in
  "/api/health", // touches no database (src/app/api/health/route.ts); Docker healthcheck (Dockerfile), smoke.sh, access-check.sh
  "/sw.js", // the browser checks for a new worker by itself, with or without a session (ServiceWorkerRegister); no learner data
  "/~offline", // precached by the worker at install (src/lib/sw/worker.ts), no database (src/app/~offline/page.tsx)
  "/manifest.webmanifest", // the PWA manifest: needed to install the app to the home screen, no learner data
  "/icon", // favicon (src/app/icon.tsx), build-time image
  "/apple-icon", // iOS home screen icon (src/app/apple-icon.tsx), build-time image
]);

/** Path prefixes (with the trailing slash, so "/iconsx" is not public). */
export const PUBLIC_PREFIXES: readonly string[] = [
  "/_next/static/", // hashed build files (JS, CSS, fonts): /login needs them; they hold no learner data
  "/icons/", // the manifest icons (src/app/icons/[file]/route.ts), build-time images
];

/**
 * True for a path that needs no session. `pathname` is the URL's own pathname (already resolved by the URL parser: dot
 * segments are gone, so "/_next/static/../api/x" arrives as "/api/x"). Exact match only: no trailing slash, no case folding.
 */
export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  return PUBLIC_PREFIXES.some((p) => pathname.startsWith(p) && pathname.length > p.length);
}

/** The API answers 401 JSON when signed out; everything else (pages, RSC payloads) is redirected to /login. */
export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}
