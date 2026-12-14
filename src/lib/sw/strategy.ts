// Which requests the service worker handles, and how (docs/ARCHITECTURE.md 3.2). A pure function: unit-tested here and
// copied VERBATIM into /sw.js by script.ts (Function.prototype.toString), so it must not use anything outside its own body
// except standard globals (URL). Anything it does not name is left to the browser and the network.
export type Strategy = "none" | "cache-first" | "page" | "rsc";
export type RequestLike = { method: string; url: string; mode: string; headers: { get(name: string): string | null } };

export function strategyFor(req: RequestLike, origin: string): Strategy {
  if (req.method !== "GET") return "none";
  const url = new URL(req.url);
  if (url.origin !== origin) return "none";
  const p = url.pathname;
  // the API: the app's own queue (src/lib/offline/http-sink.ts) retries answers; a stored answer would be a lie
  if (p === "/api" || p.startsWith("/api/")) return "none";
  if (p === "/sw.js") return "none";
  // the sign-in page is never stored: a copy could show the first-run screen or an old form, and it holds nothing for offline
  if (p === "/login") return "none";
  // hashed, immutable build files (JS, CSS, fonts) and the manifest/icons, which only change with a build (= a new worker)
  if (p.startsWith("/_next/static/")) return "cache-first";
  if (p === "/manifest.webmanifest" || p === "/icon" || p === "/apple-icon" || p.startsWith("/icons/")) return "cache-first";
  if (req.mode === "navigate") return "page";
  // Next's client-side navigation payload: header RSC: 1 and ?_rsc=<hash of the router headers>
  if (req.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return "rsc";
  return "none";
}
