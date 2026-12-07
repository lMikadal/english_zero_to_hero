// The service worker itself (docs/ARCHITECTURE.md 3.2), handwritten and small on purpose: no Serwist/Workbox.
//
// These two functions are NOT run in the app. script.ts copies their source text into /sw.js (Function.prototype.toString),
// so each must be self-contained: no imports, no module-level values, nothing but its parameters and standard globals
// (URL, Set, Array, Promise). Types are fine (they are erased). script.test.ts runs the served text against a fake worker.
//
// The overriding rule: a bug here must never wedge the app on an old or broken version. Hence:
// - pages and navigation payloads are network-first: whenever the server answers, its answer is what the learner gets;
// - every handled request falls back to the plain network if anything in here throws;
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
};
export type WorkerConfig = { version: string; offlineUrl: string; pageLimit: number; rscLimit: number };

export function workerMain(sw: WorkerScope, strategyFor: (req: RequestLike, origin: string) => Strategy, cfg: WorkerConfig): void {
  const prefix = `ezh-${cfg.version}-`;
  const STATIC = `${prefix}static`;
  const PAGES = `${prefix}pages`;
  const RSC = `${prefix}rsc`;
  const OFFLINE = `${prefix}offline`;

  // Only a plain 200 from this origin is ever stored: never an error, a 403 from the access guard, a redirect or an opaque answer.
  const storable = (res: Response) => res.status === 200 && res.type === "basic" && !res.redirected;
  const isType = (res: Response, type: string) => (res.headers.get("content-type") ?? "").includes(type);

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

  async function precache() {
    const res = await sw.fetch(cfg.offlineUrl, { cache: "reload" });
    if (!storable(res) || !isType(res, "text/html")) throw new Error(`offline page answered ${res.status}`);
    const html = await res.clone().text();
    // the build files the offline page uses (stylesheet, scripts, fonts named in its flight data); best effort
    const assets = new Set(html.match(/\/_next\/static\/[\w\-.~/%]+/g) ?? []);
    const statics = await sw.caches.open(STATIC);
    await Promise.all(
      [...assets].map(async (url) => {
        try {
          const a = await sw.fetch(url);
          if (storable(a)) await statics.put(url, a);
        } catch {
          // one missing file must not stop the worker from installing
        }
      }),
    );
    await (await sw.caches.open(OFFLINE)).put(cfg.offlineUrl, res);
  }

  async function cacheFirst(req: Request) {
    const cache = await sw.caches.open(STATIC);
    const hit = await cache.match(req, { ignoreVary: true });
    if (hit) return hit;
    const res = await sw.fetch(req);
    if (storable(res)) await store(STATIC, req, res.clone(), Number.MAX_SAFE_INTEGER);
    return res;
  }

  async function page(req: Request) {
    let res: Response;
    try {
      res = await sw.fetch(req);
    } catch (offline) {
      // no network at all: the stored copy of this address, else the offline page
      const stored = (await (await sw.caches.open(PAGES)).match(req.url)) ?? (await (await sw.caches.open(OFFLINE)).match(cfg.offlineUrl));
      if (stored) return stored;
      throw offline;
    }
    // the server answered: that answer goes to the page whatever it is (a 403 or 500 is not hidden by an older copy)
    if (storable(res) && isType(res, "text/html")) await store(PAGES, req.url, res.clone(), cfg.pageLimit);
    return res;
  }

  async function rsc(req: Request) {
    let res: Response;
    try {
      res = await sw.fetch(req);
    } catch (offline) {
      // keyed by the full request (URL with ?_rsc= and the router headers named in Vary): only ever the same request.
      // Nothing stored = fail, and Next falls back to a full page load (the `page` rule).
      const stored = await (await sw.caches.open(RSC)).match(req);
      if (stored) return stored;
      throw offline;
    }
    if (storable(res) && isType(res, "text/x-component")) await store(RSC, req, res.clone(), cfg.rscLimit);
    return res;
  }

  sw.addEventListener("install", (event) => event.waitUntil(precache().then(() => sw.skipWaiting())));

  sw.addEventListener("activate", (event) =>
    event.waitUntil(
      (async () => {
        for (const name of await sw.caches.keys()) if (!name.startsWith(prefix)) await sw.caches.delete(name);
        await sw.clients.claim();
      })(),
    ),
  );

  sw.addEventListener("fetch", (event) => {
    const req = event.request;
    const strategy = strategyFor(req, sw.location.origin);
    if (strategy === "none") return;
    const handled = strategy === "cache-first" ? cacheFirst(req) : strategy === "page" ? page(req) : rsc(req);
    // anything that goes wrong in here: the plain network, as if there were no worker
    event.respondWith(handled.catch(() => sw.fetch(req)));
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
