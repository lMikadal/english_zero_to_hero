// The service worker itself (docs/ARCHITECTURE.md 3.2), handwritten and small on purpose: no Serwist/Workbox.
//
// These two functions are NOT run in the app. script.ts copies their source text into /sw.js (Function.prototype.toString),
// so each must be self-contained: no imports, no module-level values, nothing but its parameters and standard globals
// (URL, Set, Array, Promise, setTimeout). Types are fine (they are erased). script.test.ts runs the served text against a fake worker.
//
// The overriding rule: a bug here must never wedge the app on an old or broken version. Hence:
// - pages and navigation payloads are network-first: whenever the server answers, its answer is what the learner gets;
// - every handled request falls back to the plain network if this code throws (a failed network is not tried twice);
// - a new build is a new worker (the version is in the script) that takes over at once and deletes older caches;
// - SERVICE_WORKER=off serves killWorkerMain instead, which removes everything (docs/DEPLOYMENT.md).
import type { RequestLike, Strategy } from "./strategy";

type Extendable = { waitUntil(p: Promise<unknown>): void };
type FetchEventLike = Extendable & { request: Request; respondWith(r: Promise<Response>): void };
type CacheLike = {
  match(key: RequestInfo, options?: { ignoreVary?: boolean }): Promise<Response | undefined>;
  put(key: RequestInfo, res: Response): Promise<void>;
  keys(): Promise<readonly Request[]>;
  delete(key: RequestInfo): Promise<boolean>;
};
/** The parts of ServiceWorkerGlobalScope the worker uses (the project's TypeScript lib is dom, not webworker). */
export type WorkerScope = {
  location: { origin: string };
  caches: { open(name: string): Promise<CacheLike>; keys(): Promise<string[]>; delete(name: string): Promise<boolean> };
  fetch(input: RequestInfo, init?: RequestInit): Promise<Response>;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  registration: { unregister(): Promise<boolean> };
  addEventListener(type: "install" | "activate", fn: (e: Extendable) => void): void;
  addEventListener(type: "fetch", fn: (e: FetchEventLike) => void): void;
  addEventListener(type: "message", fn: (e: Extendable & { data: unknown; ports?: readonly { postMessage(m: unknown): void }[] }) => void): void;
};
export type WorkerConfig = { version: string; offlineUrl: string; pageLimit: number; rscLimit: number; softTimeoutMs: number; hardTimeoutMs: number };

export function workerMain(sw: WorkerScope, strategyFor: (req: RequestLike, origin: string) => Strategy, cfg: WorkerConfig): void {
  const prefix = `ezh-${cfg.version}-`;
  const STATIC = `${prefix}static`;
  const OFFLINE = `${prefix}offline`;
  const META = `${prefix}meta`;

  // The "generation" (docs/plans/login-plan.md F.3): copies of pages and payloads (the learner's data) live in caches named
  // ezh-<v>-pages-<g> and ezh-<v>-rsc-<g>. A purge (login, logout) moves to g + 1 and deletes every pages-*/rsc-* cache.
  // Every fetch and warm-up takes g when it starts and stores only while g is still current, so an answer that arrives late
  // can never land in the next sign-in's cache. Reads use the current g only. g is kept in the meta cache, so it survives
  // the browser stopping and restarting the worker. The offline page and the build files hold no learner data: not touched.
  const GENERATION_KEY = new URL("/~ezh-generation", sw.location.origin).href;
  type Kind = "pages" | "rsc";
  const cacheName = (kind: Kind, g: number) => `${prefix}${kind}-${g}`;
  const isCopyCache = (name: string) => name.startsWith(`${prefix}pages`) || name.startsWith(`${prefix}rsc`);
  let generationNow: number | null = null;
  let generationRead: Promise<number> | null = null;
  /** Deletes every copy cache of this version that is not generation `g`'s (nothing reads them). Never throws. */
  async function dropOtherGenerations(g: number) {
    try {
      const keep = [cacheName("pages", g), cacheName("rsc", g)];
      for (const name of await sw.caches.keys()) if (isCopyCache(name) && !keep.includes(name)) await sw.caches.delete(name);
    } catch {
      // tried again on the next start or activate
    }
  }
  /**
   * The current generation. Resolves to the value as it was when first read, so a fetch keeps the g it started with. The
   * first read after the worker starts also deletes copies of other generations: a purge killed half way (the browser
   * stopped the worker) has already kept its new number, so what it did not delete is never read and goes here.
   */
  function generation(): Promise<number> {
    if (generationNow !== null) return Promise.resolve(generationNow);
    generationRead ??= (async () => {
      let n = 0;
      try {
        const kept = await (await sw.caches.open(META)).match(GENERATION_KEY);
        const read = kept ? Number(await kept.text()) : 0;
        n = Number.isSafeInteger(read) && read >= 0 ? read : 0;
      } catch {
        n = 0;
      }
      await dropOtherGenerations(n);
      return n;
    })().then((n) => {
      if (generationNow === null) generationNow = n;
      return n;
    });
    return generationRead;
  }

  // Only a plain 200 from this origin is ever stored: never an error, a 403 from the access guard, a redirect or an opaque answer.
  const storable = (res: Response) => res.status === 200 && res.type === "basic" && !res.redirected;
  const isType = (res: Response, type: string) => (res.headers.get("content-type") ?? "").includes(type);
  const later = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));
  /** The network failed (as opposed to a fault in this code): the fetch listener must not try the network a second time. */
  const networkFailed = (cause: unknown) => Object.assign(new Error("network failed"), { ezhNetwork: true, cause });
  type Outcome = { res: Response } | { err: unknown };

  /** Stores a copy and keeps only the newest `max` entries (Cache.put appends, so the oldest come first). Never throws. */
  async function store(name: string, key: RequestInfo, res: Response, max: number) {
    try {
      const cache = await sw.caches.open(name);
      await cache.put(key, res);
      const keys = await cache.keys();
      for (const old of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(old);
    } catch {
      // storage full or unavailable: the learner still gets the network answer
    }
  }
  async function stored(name: string, key: RequestInfo) {
    return (await sw.caches.open(name)).match(key);
  }
  /** The stored copy in the CURRENT generation's cache of this kind. */
  async function copyOf(kind: Kind, key: RequestInfo) {
    return stored(cacheName(kind, await generation()), key);
  }
  /**
   * Stores a copy only while `g` (the generation the fetch started in) is still current; if a purge came while it was
   * being written, that whole cache (no longer current: nothing reads it) is deleted again. Never throws.
   */
  async function storeCopy(g: number, kind: Kind, key: RequestInfo, res: Response, max: number) {
    if (g !== (await generation())) return;
    await store(cacheName(kind, g), key, res, max);
    if (g !== (await generation())) await sw.caches.delete(cacheName(kind, g)).catch(() => false);
  }
  /**
   * Login or logout: a new generation, and every copy of pages and payloads of this version deleted. The new number is
   * KEPT FIRST: if the worker is stopped half way through the deletes, the restarted worker reads the new number and never
   * serves what is left (and deletes it on first use). If it cannot be kept, the purge fails and nothing changes: the
   * page is told "failed" and clears things itself (src/lib/sw/purge.ts).
   */
  async function purge() {
    const g = (await generation()) + 1;
    await (await sw.caches.open(META)).put(GENERATION_KEY, new Response(String(g)));
    generationNow = Math.max(generationNow ?? 0, g);
    for (const name of await sw.caches.keys()) if (isCopyCache(name)) await sw.caches.delete(name);
  }

  /**
   * Starts the fetch and, whenever it answers (in time or late), lets `keep` store a good answer for next time. Must be
   * called synchronously inside the fetch event (waitUntil). `keep` runs before anyone reads the body: it stores a clone.
   */
  function fetchAndStore(event: FetchEventLike, req: Request, keep: (res: Response) => Promise<void>): Promise<Outcome> {
    const outcome = sw.fetch(req).then(
      (res): Outcome => ({ res }),
      (err): Outcome => ({ err }),
    );
    event.waitUntil(outcome.then((o) => ("res" in o ? keep(o.res) : undefined)).catch(() => {}));
    return outcome;
  }

  async function precache() {
    const res = await sw.fetch(cfg.offlineUrl, { cache: "reload" });
    if (!storable(res) || !isType(res, "text/html")) throw new Error(`offline page answered ${res.status}`);
    await keepAssets(await res.clone().text());
    await (await sw.caches.open(OFFLINE)).put(cfg.offlineUrl, res);
  }

  /** Stores the build files a page names (stylesheet, scripts, fonts in its flight data) that are not stored yet. Best effort. */
  async function keepAssets(html: string) {
    const assets = new Set(html.match(/\/_next\/static\/[\w\-.~/%]+/g) ?? []);
    const statics = await sw.caches.open(STATIC);
    await Promise.all(
      [...assets].map(async (url) => {
        try {
          if (await statics.match(url, { ignoreVary: true })) return;
          const a = await sw.fetch(url);
          if (storable(a) && !isType(a, "text/html")) await statics.put(url, a);
        } catch {
          // one missing file must not stop the worker from installing, or a warm-up from storing the page
        }
      }),
    );
  }

  // The home page asks for today's lesson to be stored before the learner opens it ({ type: "ezh-warm", url: "/day/N" }),
  // so the lesson still opens when the connection is gone by then. Only a lesson address of this origin, and only a plain
  // 200 page (a locked day redirects: not stored). An older copy stays when this fails.
  async function warm(path: string) {
    if (!/^\/day\/\d{1,3}$/.test(path)) return;
    const startedIn = generation(); // the generation when the warm-up began: a purge meanwhile means nothing is stored
    const url = new URL(path, sw.location.origin).href;
    const res = await sw.fetch(url);
    if (!storable(res) || !isType(res, "text/html")) return;
    // the build files first: the page appears in the cache only once what it needs to run is stored
    await keepAssets(await res.clone().text());
    await storeCopy(await startedIn, "pages", url, res, cfg.pageLimit);
  }

  async function cacheFirst(req: Request) {
    const hit = await (await sw.caches.open(STATIC)).match(req, { ignoreVary: true });
    if (hit) return hit;
    let res: Response;
    try {
      res = await sw.fetch(req);
    } catch (err) {
      throw networkFailed(err);
    }
    // never an HTML page (e.g. an error page while the server restarts): it would stay for the whole version
    if (storable(res) && !isType(res, "text/html")) await store(STATIC, req, res.clone(), Number.MAX_SAFE_INTEGER);
    return res;
  }

  // Network-first with two limits, for a network that hangs instead of failing (the home PC asleep behind Tailscale):
  // an answer within softTimeoutMs always wins. After that a stored copy of this address is served (the late answer is
  // still stored when it comes). With no copy the page waits up to hardTimeoutMs in all, then shows the offline page.
  async function page(event: FetchEventLike, req: Request) {
    const startedIn = generation();
    const network = fetchAndStore(event, req, async (res) => {
      if (!storable(res) || !isType(res, "text/html")) return;
      const copy = res.clone(); // before anything awaits: the page reads the body
      await storeCopy(await startedIn, "pages", req.url, copy, cfg.pageLimit);
    });
    let outcome = await Promise.race([network, later(cfg.softTimeoutMs)]);
    if (outcome === null) {
      const copy = await copyOf("pages", req.url);
      if (copy) return copy;
      outcome = await Promise.race([network, later(cfg.hardTimeoutMs - cfg.softTimeoutMs)]);
      if (outcome === null) {
        const off = await stored(OFFLINE, cfg.offlineUrl);
        if (off) return off;
        outcome = await network;
      }
    }
    // the server answered: that answer goes to the page whatever it is (a 403 or 500 is not hidden by an older copy)
    if ("res" in outcome) return outcome.res;
    // no network at all: the stored copy of this address, else the offline page, else fail once
    const fallback = (await copyOf("pages", req.url)) ?? (await stored(OFFLINE, cfg.offlineUrl));
    if (fallback) return fallback;
    throw networkFailed(outcome.err);
  }

  // Keyed by the full request (URL with ?_rsc= and the router headers named in Vary): only ever the same request. With no
  // stored copy it waits for the network however long it takes, and a failure makes Next load the whole page (the `page` rule).
  async function rsc(event: FetchEventLike, req: Request) {
    const startedIn = generation();
    const network = fetchAndStore(event, req, async (res) => {
      if (!storable(res) || !isType(res, "text/x-component")) return;
      const copy = res.clone();
      await storeCopy(await startedIn, "rsc", req, copy, cfg.rscLimit);
    });
    let outcome = await Promise.race([network, later(cfg.softTimeoutMs)]);
    if (outcome === null) {
      const copy = await copyOf("rsc", req);
      if (copy) return copy;
      outcome = await network;
    }
    if ("res" in outcome) return outcome.res;
    const copy = await copyOf("rsc", req);
    if (copy) return copy;
    throw networkFailed(outcome.err);
  }

  sw.addEventListener("install", (event) => event.waitUntil(precache().then(() => sw.skipWaiting())));

  sw.addEventListener("activate", (event) =>
    event.waitUntil(
      (async () => {
        // other versions' caches, and copies of this version that are not the current generation's (left by a purge that
        // could not finish): nothing reads them
        for (const name of await sw.caches.keys()) if (!name.startsWith(prefix)) await sw.caches.delete(name);
        await dropOtherGenerations(await generation());
        await sw.clients.claim();
      })(),
    ),
  );

  sw.addEventListener("message", (event) => {
    const data = event.data as { type?: unknown; url?: unknown } | null;
    if (!data || typeof data !== "object") return;
    if (data.type === "ezh-purge") {
      // the page waits for the answer on the port it sent (src/lib/sw/purge.ts); no port: purge anyway
      const reply = (m: string) => {
        try {
          event.ports?.[0]?.postMessage(m);
        } catch {
          // the page went away: nothing to tell
        }
      };
      event.waitUntil(purge().then(() => reply("done"), () => reply("failed")));
      return;
    }
    if (data.type !== "ezh-warm" || typeof data.url !== "string") return;
    event.waitUntil(warm(data.url).catch(() => {}));
  });

  sw.addEventListener("fetch", (event) => {
    const req = event.request;
    const strategy = strategyFor(req, sw.location.origin);
    if (strategy === "none") return;
    const handled = strategy === "cache-first" ? cacheFirst(req) : strategy === "page" ? page(event, req) : rsc(event, req);
    // A fault in this code: the plain network, as if there were no worker. The network itself failing: fail once, no second try.
    event.respondWith(
      handled.catch((e: unknown) => ((e as { ezhNetwork?: boolean } | null)?.ezhNetwork ? Promise.reject((e as { cause: unknown }).cause) : sw.fetch(req))),
    );
  });
}

/** SERVICE_WORKER=off: takes over at once, handles no request, deletes every cache and unregisters itself. */
export function killWorkerMain(sw: WorkerScope): void {
  sw.addEventListener("install", (event) => event.waitUntil(sw.skipWaiting()));
  sw.addEventListener("activate", (event) =>
    event.waitUntil(
      (async () => {
        for (const name of await sw.caches.keys()) await sw.caches.delete(name);
        await sw.registration.unregister();
      })(),
    ),
  );
}
