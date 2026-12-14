// @vitest-environment node
// Runs the EXACT text /sw.js serves (serviceWorkerScript) against a fake service worker global: fake caches, a fake
// network, and the install / activate / fetch events a browser would fire. docs/ARCHITECTURE.md 3.2 has the rules.
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/sw.js/route";
import { HARD_TIMEOUT_MS, OFFLINE_URL, PAGE_LIMIT, RSC_LIMIT, SOFT_TIMEOUT_MS, serviceWorkerScript } from "./script";

const ORIGIN = "https://ezh.example.ts.net";
const abs = (u: string) => new URL(u, ORIGIN).href;

type FakeRequest = { method: string; url: string; mode: string; headers: Headers };
type Key = string | FakeRequest;

/** A response as the browser's fetch gives it: type "basic" (same origin) unless told otherwise. */
function res(body: string, o: { status?: number; type?: string; redirected?: boolean; headers?: Record<string, string> } = {}): Response {
  const r = new Response(o.status === 204 ? null : body, { status: o.status ?? 200, headers: o.headers ?? {} });
  Object.defineProperty(r, "type", { value: o.type ?? "basic" });
  Object.defineProperty(r, "redirected", { value: o.redirected ?? false });
  return r;
}
const html = (body: string, status = 200) => res(body, { status, headers: { "content-type": "text/html; charset=utf-8", vary: "RSC, Next-Router-State-Tree, Next-Router-Prefetch" } });
const flight = (body: string) => res(body, { headers: { "content-type": "text/x-component", vary: "RSC, Next-Router-State-Tree, Next-Router-Prefetch" } });

/** The parts of the Cache API the worker uses, with the real rules that matter: URL + Vary matching, put replaces and appends. */
class FakeCache {
  entries: { url: string; headers: Headers | null; res: Response }[] = [];
  private q(k: Key) {
    return typeof k === "string" ? { url: abs(k), headers: null } : { url: k.url, headers: k.headers };
  }
  private hit(e: FakeCache["entries"][number], k: Key, ignoreVary = false) {
    const q = this.q(k);
    if (e.url !== q.url) return false;
    if (ignoreVary) return true;
    const vary = (e.res.headers.get("vary") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    return vary.every((n) => (e.headers?.get(n) ?? null) === (q.headers?.get(n) ?? null));
  }
  async match(k: Key, o?: { ignoreVary?: boolean }) {
    const e = this.entries.find((x) => this.hit(x, k, o?.ignoreVary));
    return e ? e.res.clone() : undefined;
  }
  async put(k: Key, r: Response) {
    this.entries = this.entries.filter((x) => !this.hit(x, k));
    this.entries.push({ ...this.q(k), res: r });
  }
  async keys() {
    return this.entries.map((e) => ({ url: e.url, headers: e.headers ?? new Headers() }));
  }
  async delete(k: Key) {
    const before = this.entries.length;
    this.entries = this.entries.filter((x) => !this.hit(x, k));
    return this.entries.length < before;
  }
}
class FakeCaches {
  map = new Map<string, FakeCache>();
  async open(n: string) {
    if (!this.map.has(n)) this.map.set(n, new FakeCache());
    return this.map.get(n)!;
  }
  async keys() {
    return [...this.map.keys()];
  }
  async delete(n: string) {
    return this.map.delete(n);
  }
}

type Net = (url: string, req: Key) => Response | Promise<Response>;
const offline: Net = () => {
  throw new TypeError("Failed to fetch");
};

const OFFLINE_HTML = `<!DOCTYPE html><html><head><link rel="stylesheet" href="/_next/static/css/app.css"/><script src="/_next/static/chunks/main.js" async=""></script></head><body>ออฟไลน์<script>self.__next_f.push([1,"HL[\\"/_next/static/media/font.woff2\\",\\"font\\"]"])</script></body></html>`;

/** Loads the served script into a fresh fake worker global. `net` answers every network request the worker makes. */
/** `caches` lets a test start a worker on the storage an earlier one left (the browser stopping and restarting the worker). */
function boot(script: string, net: Net, caches = new FakeCaches()) {
  const listeners: Record<string, (e: unknown) => void> = {};
  const state = { net };
  const fetch = vi.fn(async (r: Key) => state.net(typeof r === "string" ? abs(r) : r.url, r));
  const self = {
    location: { origin: ORIGIN },
    caches,
    fetch,
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
    registration: { unregister: vi.fn(async () => true) },
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      listeners[type] = fn;
    },
  };
  new Function("self", script)(self);

  async function extendable(type: string) {
    const waits: Promise<unknown>[] = [];
    listeners[type]?.({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  }
  type Opts = { method?: string; mode?: string; headers?: Record<string, string> };
  /** Fires a fetch event and hands back what the worker answered (null = no respondWith) and everything it asked to wait for. */
  function fire(path: string, o: Opts = {}) {
    const r: FakeRequest = { method: o.method ?? "GET", url: abs(path), mode: o.mode ?? "cors", headers: new Headers(o.headers ?? {}) };
    let responded: Promise<Response> | null = null;
    const waits: Promise<unknown>[] = [];
    listeners.fetch?.({ request: r, respondWith: (p: Promise<Response>) => (responded = p), waitUntil: (p: Promise<unknown>) => waits.push(p) });
    return { response: responded as Promise<Response> | null, background: () => Promise.all(waits) };
  }
  /** Fires a fetch event. "unhandled" = the worker left it to the browser (no respondWith). */
  async function request(path: string, o: Opts = {}): Promise<Response | "unhandled"> {
    const f = fire(path, o);
    if (!f.response) return "unhandled";
    const out = await f.response;
    await f.background();
    return out;
  }
  const page = (path: string) => request(path, { mode: "navigate" });
  /** Fires a message event (a page's postMessage) and waits for everything the worker asked to wait for. */
  async function message(data: unknown, ports: { postMessage(m: unknown): void }[] = []) {
    const waits: Promise<unknown>[] = [];
    listeners.message?.({ data, ports, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  }
  return { self, caches, fetch, fire, listeners, message, install: () => extendable("install"), activate: () => extendable("activate"), request, page, setNet: (n: Net) => (state.net = n) };
}

/** An online server: the offline page and its assets, and a page/asset per URL. */
const server: Net = (url) => {
  const p = new URL(url).pathname;
  if (p === OFFLINE_URL) return html(OFFLINE_HTML);
  if (p.startsWith("/_next/static/")) return res(`asset ${p}`);
  return html(`page ${p}`);
};

/** A worker installed and activated against `server`, then answering from `net`. */
async function installed(version = "b1", net: Net = server) {
  const w = boot(serviceWorkerScript({ version, enabled: true }), server);
  await w.install();
  await w.activate();
  w.setNet(net);
  return w;
}
const text = async (r: Response | "unhandled") => {
  if (r === "unhandled") throw new Error("not handled by the worker");
  return r.text();
};

describe("the served script", () => {
  it("carries its version, so a new build is a new worker", () => {
    const a = serviceWorkerScript({ version: "build-a", enabled: true });
    const b = serviceWorkerScript({ version: "build-b", enabled: true });
    expect(a).toContain("build-a");
    expect(b).toContain("build-b");
    expect(a).not.toBe(b);
  });

  it("does not depend on anything outside itself (it runs in the worker, not in the app bundle)", () => {
    expect(() => boot(serviceWorkerScript({ version: "x", enabled: true }), server)).not.toThrow();
    expect(() => boot(serviceWorkerScript({ version: "x", enabled: false }), server)).not.toThrow();
  });
});

describe("install and activate", () => {
  it("precaches the offline page and the build files it references, then takes over at once", async () => {
    const w = boot(serviceWorkerScript({ version: "b1", enabled: true }), server);
    await w.install();
    expect(w.self.skipWaiting).toHaveBeenCalled();
    const names = await w.caches.keys();
    expect(names.every((n) => n.startsWith("ezh-b1-"))).toBe(true);
    const all = [...w.caches.map.values()].flatMap((c) => c.entries.map((e) => new URL(e.url).pathname));
    expect(all).toEqual(expect.arrayContaining([OFFLINE_URL, "/_next/static/css/app.css", "/_next/static/chunks/main.js", "/_next/static/media/font.woff2"]));
    await w.activate();
    expect(w.self.clients.claim).toHaveBeenCalled();
  });

  it("fails the install (the old worker or none stays) when the offline page is not a 200 page, e.g. the access guard's 403", async () => {
    const w = boot(serviceWorkerScript({ version: "b1", enabled: true }), (url) => (new URL(url).pathname === OFFLINE_URL ? html("forbidden", 403) : server(url, url)));
    await expect(w.install()).rejects.toThrow();
    expect(w.self.skipWaiting).not.toHaveBeenCalled();
  });

  it("still installs when one referenced build file cannot be fetched", async () => {
    const w = boot(serviceWorkerScript({ version: "b1", enabled: true }), (url) => (url.endsWith("main.js") ? res("gone", { status: 404 }) : server(url, url)));
    await w.install();
    expect(w.self.skipWaiting).toHaveBeenCalled();
  });

  it("deletes every cache of an older version on activate and keeps its own", async () => {
    const w = boot(serviceWorkerScript({ version: "b2", enabled: true }), server);
    await w.caches.open("ezh-b1-pages");
    await w.caches.open("ezh-b1-static");
    await w.caches.open("something-else");
    await w.install();
    await w.activate();
    const names = await w.caches.keys();
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((n) => n.startsWith("ezh-b2-"))).toBe(true);
  });
});

describe("requests the worker does not touch", () => {
  it("leaves POSTs, the API and unknown files to the browser", async () => {
    const w = await installed();
    expect(await w.request("/api/attempts", { method: "POST" })).toBe("unhandled");
    expect(await w.request("/api/health")).toBe("unhandled");
    expect(await w.request("/api/health", { mode: "navigate" })).toBe("unhandled");
    expect(await w.request("/audio/x.mp3")).toBe("unhandled");
    expect(await w.request("/sw.js")).toBe("unhandled");
  });
});

describe("pages (navigations): network first", () => {
  it("online: returns the network page and stores it; offline: serves the stored copy of that URL", async () => {
    const w = await installed();
    expect(await text(await w.page("/day/2"))).toBe("page /day/2");
    w.setNet(offline);
    expect(await text(await w.page("/day/2"))).toBe("page /day/2");
  });

  it("offline and never visited: the offline page", async () => {
    const w = await installed();
    w.setNet(offline);
    expect(await text(await w.page("/never-seen"))).toBe(OFFLINE_HTML);
  });

  it("online always wins: a newer page replaces the stored one", async () => {
    const w = await installed();
    await w.page("/");
    w.setNet((url) => html(`fresh ${new URL(url).pathname}`));
    expect(await text(await w.page("/"))).toBe("fresh /");
    w.setNet(offline);
    expect(await text(await w.page("/"))).toBe("fresh /");
  });

  it("a 403 from the access guard reaches the page as it is, is not stored, and a stored page does not hide it", async () => {
    const w = await installed();
    await w.page("/progress"); // stored while allowed
    w.setNet(() => html("forbidden", 403));
    const r = await w.page("/progress");
    expect(r !== "unhandled" && r.status).toBe(403);
    w.setNet(offline);
    expect(await text(await w.page("/progress"))).toBe("page /progress"); // the 403 did not replace it
  });

  it("never stores a non-200, a redirect or an opaque response", async () => {
    const w = await installed();
    w.setNet((url) => {
      const p = new URL(url).pathname;
      if (p === "/err") return html("boom", 500);
      if (p === "/moved") return res("", { status: 0, type: "opaqueredirect" });
      if (p === "/followed") return res("elsewhere", { redirected: true, headers: { "content-type": "text/html" } });
      if (p === "/opaque") return res("", { status: 0, type: "opaque" });
      return res("not html", { headers: { "content-type": "application/json" } });
    });
    for (const p of ["/err", "/moved", "/followed", "/opaque", "/json"]) await w.page(p);
    w.setNet(offline);
    for (const p of ["/err", "/moved", "/followed", "/opaque", "/json"]) expect(await text(await w.page(p)), p).toBe(OFFLINE_HTML);
  });

  it(`keeps only the newest ${PAGE_LIMIT} pages`, async () => {
    const w = await installed();
    for (let i = 0; i < PAGE_LIMIT + 5; i++) await w.page(`/p/${i}`);
    const pages = [...w.caches.map.entries()].find(([n]) => /-pages-\d+$/.test(n))![1];
    expect(pages.entries).toHaveLength(PAGE_LIMIT);
    expect(pages.entries.some((e) => e.url.endsWith("/p/0"))).toBe(false);
    expect(pages.entries.some((e) => e.url.endsWith(`/p/${PAGE_LIMIT + 4}`))).toBe(true);
  });
});

describe("client-side navigation payloads (RSC): network first, only ever the same request", () => {
  const rscHeaders = (tree: string) => ({ RSC: "1", "Next-Router-State-Tree": tree });

  it("online: stored; offline: the same request gets the stored payload", async () => {
    const w = await installed("b1", (url) => flight(`flight ${url}`));
    const first = await text(await w.request("/day/2?_rsc=a1", { headers: rscHeaders("t1") }));
    w.setNet(offline);
    expect(await text(await w.request("/day/2?_rsc=a1", { headers: rscHeaders("t1") }))).toBe(first);
  });

  it("offline: a different request (other URL or other router state) fails instead of getting someone else's payload", async () => {
    const w = await installed("b1", (url) => flight(`flight ${url}`));
    await w.request("/day/2?_rsc=a1", { headers: rscHeaders("t1") });
    w.setNet(offline);
    await expect(w.request("/day/2?_rsc=a1", { headers: rscHeaders("t2") })).rejects.toThrow();
    await expect(w.request("/day/3?_rsc=a1", { headers: rscHeaders("t1") })).rejects.toThrow();
  });

  it("never stores a payload that is not a 200 flight response", async () => {
    const w = await installed("b1", () => html("forbidden", 403));
    await w.request("/x?_rsc=1", { headers: rscHeaders("t") });
    w.setNet(offline);
    await expect(w.request("/x?_rsc=1", { headers: rscHeaders("t") })).rejects.toThrow();
  });

  it(`keeps only the newest ${RSC_LIMIT} payloads`, async () => {
    const w = await installed("b1", (url) => flight(`flight ${url}`));
    for (let i = 0; i < RSC_LIMIT + 3; i++) await w.request(`/p/${i}?_rsc=x`, { headers: rscHeaders("t") });
    const rsc = [...w.caches.map.entries()].find(([n]) => /-rsc-\d+$/.test(n))![1];
    expect(rsc.entries).toHaveLength(RSC_LIMIT);
  });
});

describe("build files, manifest and icons: cache first", () => {
  it("fetches once, then serves from the cache without the network", async () => {
    const w = await installed();
    expect(await text(await w.request("/_next/static/chunks/day.js"))).toBe("asset /_next/static/chunks/day.js");
    w.setNet(offline);
    expect(await text(await w.request("/_next/static/chunks/day.js"))).toBe("asset /_next/static/chunks/day.js");
  });

  it("does not store a failed answer", async () => {
    const w = await installed();
    w.setNet(() => res("nope", { status: 404 }));
    await w.request("/_next/static/chunks/missing.js");
    w.setNet(offline);
    await expect(w.request("/_next/static/chunks/missing.js")).rejects.toThrow();
  });
});

describe("a fault inside the worker falls back to the plain network", () => {
  it("returns the network answer when the caches throw", async () => {
    const w = await installed();
    w.self.caches.open = async () => {
      throw new Error("cache storage broken");
    };
    expect(await text(await w.page("/day/2"))).toBe("page /day/2");
    expect(await text(await w.request("/_next/static/chunks/x.js"))).toBe("asset /_next/static/chunks/x.js");
  });
});

describe("kill switch (enabled: false)", () => {
  it("serves a worker that handles no request, deletes every cache and unregisters itself", async () => {
    const w = boot(serviceWorkerScript({ version: "b9", enabled: false }), server);
    await w.caches.open("ezh-b1-pages");
    await w.caches.open("ezh-b1-static");
    await w.install();
    expect(w.self.skipWaiting).toHaveBeenCalled();
    await w.activate();
    expect(await w.caches.keys()).toEqual([]);
    expect(w.self.registration.unregister).toHaveBeenCalled();
    expect(w.listeners.fetch).toBeUndefined();
    expect(w.fetch).not.toHaveBeenCalled();
  });
});

/** A network answer the test releases by hand. */
function deferred() {
  let resolve!: (r: Response) => void;
  const promise = new Promise<Response>((r) => (resolve = r));
  return { promise, resolve };
}

describe("a network that hangs (the home PC asleep): timeouts", () => {
  afterEach(() => vi.useRealTimers());

  it("a server that answers before the timeout always wins over a stored copy", async () => {
    const w = await installed();
    await w.page("/day/2");
    vi.useFakeTimers();
    const late = deferred();
    w.setNet(() => late.promise);
    const f = w.fire("/day/2", { mode: "navigate" });
    await vi.advanceTimersByTimeAsync(SOFT_TIMEOUT_MS - 100);
    late.resolve(html("fresh"));
    expect(await (await f.response!).text()).toBe("fresh");
  });

  it(`page: no answer after ${SOFT_TIMEOUT_MS} ms + a stored copy -> the copy; the late answer is stored for next time`, async () => {
    const w = await installed();
    await w.page("/day/2");
    vi.useFakeTimers();
    const late = deferred();
    w.setNet(() => late.promise);
    const f = w.fire("/day/2", { mode: "navigate" });
    await vi.advanceTimersByTimeAsync(SOFT_TIMEOUT_MS);
    expect(await (await f.response!).text()).toBe("page /day/2");
    late.resolve(html("late but newer"));
    await f.background();
    vi.useRealTimers();
    w.setNet(offline);
    expect(await text(await w.page("/day/2"))).toBe("late but newer");
  });

  it(`page: nothing stored -> keeps waiting past ${SOFT_TIMEOUT_MS} ms and takes a slow answer`, async () => {
    const w = await installed();
    vi.useFakeTimers();
    const late = deferred();
    w.setNet(() => late.promise);
    const f = w.fire("/never", { mode: "navigate" });
    let settled = false;
    void f.response!.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(SOFT_TIMEOUT_MS + 1000);
    expect(settled).toBe(false);
    late.resolve(html("slow but here"));
    expect(await (await f.response!).text()).toBe("slow but here");
  });

  it(`page: nothing stored and still no answer after ${HARD_TIMEOUT_MS} ms -> the offline page`, async () => {
    const w = await installed();
    vi.useFakeTimers();
    w.setNet(() => new Promise<Response>(() => {}));
    const f = w.fire("/never", { mode: "navigate" });
    let settled = false;
    void f.response!.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(HARD_TIMEOUT_MS - 100);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(await (await f.response!).text()).toBe(OFFLINE_HTML);
  });

  it(`rsc: no answer after ${SOFT_TIMEOUT_MS} ms + the same request stored -> the stored payload; the late one is stored`, async () => {
    const hdr = { RSC: "1", "Next-Router-State-Tree": "t" };
    const w = await installed("b1", (url) => flight(`old ${new URL(url).pathname}`));
    await w.request("/day/2?_rsc=a", { headers: hdr });
    vi.useFakeTimers();
    const late = deferred();
    w.setNet(() => late.promise);
    const f = w.fire("/day/2?_rsc=a", { headers: hdr });
    await vi.advanceTimersByTimeAsync(SOFT_TIMEOUT_MS);
    expect(await (await f.response!).text()).toBe("old /day/2");
    late.resolve(flight("new"));
    await f.background();
    vi.useRealTimers();
    w.setNet(offline);
    expect(await text(await w.request("/day/2?_rsc=a", { headers: hdr }))).toBe("new");
  });

  it("rsc: nothing stored -> waits for the network however long it takes (no offline page for a payload)", async () => {
    const w = await installed();
    vi.useFakeTimers();
    const late = deferred();
    w.setNet(() => late.promise);
    const f = w.fire("/x?_rsc=1", { headers: { RSC: "1" } });
    let settled = false;
    void f.response!.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(HARD_TIMEOUT_MS * 3);
    expect(settled).toBe(false);
    late.resolve(flight("finally"));
    expect(await (await f.response!).text()).toBe("finally");
  });
});

describe("a failed network is tried once, not twice", () => {
  it("page / rsc / cache-first with nothing stored: one fetch, then the request fails", async () => {
    const w = await installed();
    await w.caches.delete([...w.caches.map.keys()].find((n) => n.endsWith("-offline"))!); // no offline page either
    w.setNet(offline);
    for (const [path, o] of [["/never", { mode: "navigate" }], ["/x?_rsc=1", { headers: { RSC: "1" } }], ["/_next/static/chunks/new.js", {}]] as const) {
      w.fetch.mockClear();
      await expect(w.request(path, o)).rejects.toThrow();
      expect(w.fetch, path).toHaveBeenCalledTimes(1);
    }
  });

  it("but a fault in the worker's own code does fall back to the network", async () => {
    const w = await installed();
    w.self.caches.open = async () => {
      throw new Error("cache storage broken");
    };
    w.fetch.mockClear();
    expect(await text(await w.request("/_next/static/chunks/x.js"))).toBe("asset /_next/static/chunks/x.js");
    expect(w.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("cache-first never keeps an HTML page", () => {
  it("a 200 HTML answer for a build file, an icon or the manifest (e.g. during a restart) is passed on but not stored", async () => {
    const w = await installed();
    w.setNet(() => html("starting up"));
    const paths = ["/_next/static/chunks/a.js", "/icons/icon-192.png", "/manifest.webmanifest"];
    for (const p of paths) await w.request(p);
    w.setNet(offline);
    for (const p of paths) await expect(w.request(p), p).rejects.toThrow();
  });
});

describe("kill switch as /sw.js serves it", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("the route's text with SERVICE_WORKER=off: skipWaiting, deletes every cache, unregisters, handles no request", async () => {
    vi.stubEnv("SERVICE_WORKER", "off");
    const w = boot(await GET().text(), server);
    await w.caches.open("ezh-old-pages");
    await w.install();
    expect(w.self.skipWaiting).toHaveBeenCalled();
    await w.activate();
    expect(await w.caches.keys()).toEqual([]);
    expect(w.self.registration.unregister).toHaveBeenCalled();
    expect(w.listeners.fetch).toBeUndefined();
  });
});

describe("warming a lesson (the home page asks for today's lesson to be stored before it is opened)", () => {
  const lesson = `<!DOCTYPE html><html><head><script src="/_next/static/chunks/player.js" async=""></script></head><body>lesson 7</body></html>`;
  const withLesson: Net = (url, req) => (new URL(url).pathname === "/day/7" ? html(lesson) : server(url, req));
  const paths = (w: Awaited<ReturnType<typeof installed>>) => [...w.caches.map.values()].flatMap((c) => c.entries.map((e) => new URL(e.url).pathname));

  it("stores the lesson page and the build files it names, so it opens with no connection", async () => {
    const w = await installed("b1", withLesson);
    await w.message({ type: "ezh-warm", url: "/day/7" });
    expect(paths(w)).toEqual(expect.arrayContaining(["/day/7", "/_next/static/chunks/player.js"]));
    w.setNet(offline);
    expect(await text(await w.page("/day/7"))).toContain("lesson 7");
    expect(await text(await w.request("/_next/static/chunks/player.js"))).toBe("asset /_next/static/chunks/player.js");
  });

  it("stores nothing that is not a plain 200 page (a locked day's redirect, an error, the access guard)", async () => {
    for (const answer of [html("forbidden", 403), html("boom", 500), res("moved", { redirected: true, headers: { "content-type": "text/html" } }), res("{}", { headers: { "content-type": "application/json" } })]) {
      const w = await installed("b1", (url, req) => (new URL(url).pathname === "/day/7" ? answer.clone() : server(url, req)));
      await w.message({ type: "ezh-warm", url: "/day/7" });
      expect(paths(w)).not.toContain("/day/7");
    }
  });

  it("only ever warms a lesson address of this origin: anything else is ignored without a request", async () => {
    const w = await installed("b1", withLesson);
    w.fetch.mockClear();
    for (const data of [null, "x", {}, { type: "other", url: "/day/7" }, { type: "ezh-warm" }, { type: "ezh-warm", url: 7 }, { type: "ezh-warm", url: "/api/health" }, { type: "ezh-warm", url: "/settings" }, { type: "ezh-warm", url: "/day/7?x=1" }, { type: "ezh-warm", url: "/day/7/extra" }, { type: "ezh-warm", url: "https://evil.example/day/7" }, { type: "ezh-warm", url: "//evil.example/day/7" }]) {
      await w.message(data);
    }
    expect(w.fetch).not.toHaveBeenCalled();
  });

  it("a failed warm-up is silent and leaves an older copy alone", async () => {
    const w = await installed("b1", withLesson);
    await w.message({ type: "ezh-warm", url: "/day/7" });
    w.setNet(offline);
    await expect(w.message({ type: "ezh-warm", url: "/day/7" })).resolves.toBeUndefined();
    expect(await text(await w.page("/day/7"))).toContain("lesson 7");
  });

  it("the kill-switch worker has no message handler", () => {
    expect(boot(serviceWorkerScript({ version: "x", enabled: false }), server).listeners.message).toBeUndefined();
  });
});

// docs/plans/login-plan.md F.3: ONE mechanism, the "generation". Copies of pages and payloads live in caches named
// ezh-<v>-pages-<g> / ezh-<v>-rsc-<g>; g is kept in ezh-<v>-meta (it survives the worker being stopped). Every fetch and
// warm-up remembers g when it starts and stores only if g is still current, so an answer that arrives late can never be
// written into the cache of the next sign-in. A page asks for { type: "ezh-purge" } with a MessageChannel port: the worker
// moves to g + 1, deletes every pages-* / rsc-* cache of its version and answers "done".
describe("generation: a late answer never lands in the next sign-in's cache", () => {
  const purge = async (w: { message: (d: unknown, p?: { postMessage(m: unknown): void }[]) => Promise<void> }) => {
    const replies: unknown[] = [];
    await w.message({ type: "ezh-purge" }, [{ postMessage: (m) => replies.push(m) }]);
    return replies;
  };
  const bodies = async (w: Awaited<ReturnType<typeof installed>>) =>
    (await Promise.all([...w.caches.map.values()].flatMap((c) => c.entries.map((e) => e.res.clone().text())))).join("\n");
  const rscHeaders = { RSC: "1", "Next-Router-State-Tree": "t" };

  it("copies are kept under the current generation's names; no cache name or key carries anything but the version and URLs", async () => {
    const w = await installed("b1", (url, req) => (new URL(url).searchParams.has("_rsc") ? flight("payload") : server(url, req)));
    await w.page("/day/2");
    await w.request("/day/2?_rsc=a", { headers: rscHeaders });
    const names = await w.caches.keys();
    expect(names).toEqual(expect.arrayContaining(["ezh-b1-pages-0", "ezh-b1-rsc-0"]));
    for (const n of names) expect(n).toMatch(/^ezh-b1-(static|offline|meta|pages-\d+|rsc-\d+)$/);
    for (const c of w.caches.map.values()) for (const e of c.entries) expect(e.url.startsWith(`${ORIGIN}/`)).toBe(true);
  });

  it("purge answers done, deletes every stored page and payload, keeps the offline page and the build files", async () => {
    const w = await installed("b1", (url, req) => (new URL(url).searchParams.has("_rsc") ? flight("payload") : server(url, req)));
    await w.page("/day/2");
    await w.request("/day/2?_rsc=a", { headers: rscHeaders });
    await w.request("/_next/static/chunks/day.js");
    expect(await purge(w)).toEqual(["done"]);
    expect((await w.caches.keys()).some((n) => /-(pages|rsc)-0$/.test(n))).toBe(false);
    w.setNet(offline);
    expect(await text(await w.page("/day/2"))).toBe(OFFLINE_HTML); // the earlier learner's page is gone
    await expect(w.request("/day/2?_rsc=a", { headers: rscHeaders })).rejects.toThrow();
    expect(await text(await w.request("/_next/static/chunks/day.js"))).toBe("asset /_next/static/chunks/day.js");
    expect(await text(await w.request("/_next/static/css/app.css"))).toBe("asset /_next/static/css/app.css");
  });

  it("after a purge new pages are stored and served offline as before (the next generation works)", async () => {
    const w = await installed();
    await purge(w);
    await w.page("/settings");
    w.setNet(offline);
    expect(await text(await w.page("/settings"))).toBe("page /settings");
    expect(await w.caches.keys()).toContain("ezh-b1-pages-1");
  });

  it("a page answer that arrives after a purge is passed to its page but never stored", async () => {
    const w = await installed();
    const late = deferred();
    w.setNet(() => late.promise);
    const f = w.fire("/day/2", { mode: "navigate" });
    expect(await purge(w)).toEqual(["done"]);
    late.resolve(html("A's late page"));
    expect(await (await f.response!).text()).toBe("A's late page");
    await f.background();
    expect(await bodies(w)).not.toContain("A's late page");
    w.setNet(offline);
    expect(await text(await w.page("/day/2"))).toBe(OFFLINE_HTML);
  });

  it("the same for a late answer after the soft timeout served an old copy (the waitUntil store)", async () => {
    const w = await installed();
    await w.page("/day/2");
    vi.useFakeTimers();
    try {
      const late = deferred();
      w.setNet(() => late.promise);
      const f = w.fire("/day/2", { mode: "navigate" });
      await vi.advanceTimersByTimeAsync(SOFT_TIMEOUT_MS);
      expect(await (await f.response!).text()).toBe("page /day/2");
      await purge(w);
      late.resolve(html("A's late page"));
      await f.background();
    } finally {
      vi.useRealTimers();
    }
    expect(await bodies(w)).not.toContain("A's late page");
    w.setNet(offline);
    expect(await text(await w.page("/day/2"))).toBe(OFFLINE_HTML);
  });

  it("a payload (RSC) answer that arrives after a purge is never stored", async () => {
    const w = await installed();
    const late = deferred();
    w.setNet(() => late.promise);
    const f = w.fire("/day/2?_rsc=a", { headers: rscHeaders });
    await purge(w);
    late.resolve(flight("A's late payload"));
    await f.response;
    await f.background();
    expect(await bodies(w)).not.toContain("A's late payload");
  });

  it("a warm-up that was under way when the purge came stores nothing", async () => {
    const w = await installed();
    const late = deferred();
    w.setNet((url, req) => (new URL(url).pathname === "/day/7" ? late.promise : server(url, req)));
    const warming = w.message({ type: "ezh-warm", url: "/day/7" });
    await purge(w);
    late.resolve(html("<html><body>A's lesson 7</body></html>"));
    await warming;
    expect(await bodies(w)).not.toContain("A's lesson 7");
  });

  it("a write racing the purge (generation checked, then the purge, then the write) leaves no copy behind", async () => {
    const w = await installed();
    const open = w.caches.open.bind(w.caches);
    let raced = false;
    w.caches.open = async (n: string) => {
      if (n === "ezh-b1-pages-0" && !raced) {
        raced = true;
        await purge(w); // lands between the store's generation check and its write
      }
      return open(n);
    };
    await w.page("/day/2");
    expect(raced).toBe(true);
    expect(await w.caches.keys()).not.toContain("ezh-b1-pages-0");
    w.caches.open = open;
    w.setNet(offline);
    expect(await text(await w.page("/day/2"))).toBe(OFFLINE_HTML);
  });

  it("the generation survives the worker being stopped and started again (iOS stops idle workers)", async () => {
    const w = await installed();
    await w.page("/day/2");
    await purge(w);
    await purge(w);
    const again = boot(serviceWorkerScript({ version: "b1", enabled: true }), server, w.caches); // same storage, fresh worker
    await again.page("/settings");
    expect(await again.caches.keys()).toContain("ezh-b1-pages-2");
    const third = boot(serviceWorkerScript({ version: "b1", enabled: true }), offline, w.caches);
    expect(await text(await third.page("/settings"))).toBe("page /settings");
    expect(await text(await third.page("/day/2"))).toBe(OFFLINE_HTML);
  });

  it("activate deletes other versions' caches and page copies of any generation but the current one; keeps its own", async () => {
    const w = await installed("b2");
    await w.page("/a");
    await purge(w);
    await w.page("/b");
    for (const leftover of ["ezh-b1-pages", "ezh-b1-meta", "ezh-b2-pages", "ezh-b2-rsc", "ezh-b2-pages-0", "ezh-b2-rsc-0"]) await w.caches.open(leftover);
    await w.activate();
    expect((await w.caches.keys()).sort()).toEqual(["ezh-b2-meta", "ezh-b2-offline", "ezh-b2-pages-1", "ezh-b2-static"]);
    expect(w.self.clients.claim).toHaveBeenCalled();
    w.setNet(offline);
    expect(await text(await w.page("/b"))).toBe("page /b");
  });

  it("a purge without a reply port (or with a port that throws) still purges; other messages are ignored as before", async () => {
    const w = await installed();
    await w.page("/day/2");
    await w.message({ type: "ezh-purge" });
    expect((await w.caches.keys()).some((n) => /-pages-0$/.test(n))).toBe(false);
    await w.page("/day/3");
    await w.message({ type: "ezh-purge" }, [{ postMessage: () => { throw new Error("port closed"); } }]);
    expect((await w.caches.keys()).some((n) => /-pages-1$/.test(n))).toBe(false);
    w.fetch.mockClear();
    for (const data of [{ type: "ezh-purge-all" }, { type: "EZH-PURGE" }, "ezh-purge"]) await w.message(data);
    expect(w.fetch).not.toHaveBeenCalled();
    expect(await w.caches.keys()).toContain("ezh-b1-meta");
  });

  it("purge keeps the new generation BEFORE deleting: a worker killed mid-purge never serves a surviving old copy after restart", async () => {
    const w = await installed("b1", (url, req) => (new URL(url).searchParams.has("_rsc") ? flight("A's payload") : server(url, req)));
    await w.page("/day/2");
    await w.request("/day/2?_rsc=a", { headers: rscHeaders });
    const del = w.caches.delete.bind(w.caches);
    let copiesDeleted = 0;
    // the worker is killed after deleting the first copy cache: every later delete never finishes
    w.caches.delete = async (n: string) => (/-(pages|rsc)-/.test(n) && copiesDeleted++ >= 1 ? new Promise<boolean>(() => {}) : del(n));
    void w.message({ type: "ezh-purge" }, [{ postMessage: () => {} }]);
    await new Promise((r) => setTimeout(r, 20));
    expect(copiesDeleted).toBe(2); // one deleted, the second "killed"
    w.caches.delete = del;
    const survivors = (await w.caches.keys()).filter((n) => /-(pages|rsc)-0$/.test(n));
    expect(survivors).toHaveLength(1);
    const again = boot(serviceWorkerScript({ version: "b1", enabled: true }), offline, w.caches); // restarted, no activate
    expect(await text(await again.page("/day/2"))).toBe(OFFLINE_HTML);
    await expect(again.request("/day/2?_rsc=a", { headers: rscHeaders })).rejects.toThrow();
    // and the first use after the restart deletes what the killed purge left
    expect((await again.caches.keys()).filter((n) => /-(pages|rsc)-0$/.test(n))).toEqual([]);
  });

  it("a generation that cannot be kept fails the purge: replies failed, deletes nothing, stays on the same generation", async () => {
    const w = await installed();
    await w.page("/day/2");
    const open = w.caches.open.bind(w.caches);
    w.caches.open = async (n: string) => {
      const c = await open(n);
      if (n !== "ezh-b1-meta") return c;
      return Object.assign(Object.create(Object.getPrototypeOf(c)), c, { put: async () => { throw new Error("quota"); } });
    };
    expect(await purge(w)).toEqual(["failed"]);
    w.caches.open = open;
    expect(await w.caches.keys()).toContain("ezh-b1-pages-0");
    await w.page("/day/3");
    expect(await w.caches.keys()).not.toContain("ezh-b1-pages-1");
  });

  it("an old page's warm-up message still works with this worker (iPhones keep old pages open across an update)", async () => {
    const lesson = `<!DOCTYPE html><html><body>lesson 7</body></html>`;
    const w = await installed("b1", (url, req) => (new URL(url).pathname === "/day/7" ? html(lesson) : server(url, req)));
    await w.message({ type: "ezh-warm", url: "/day/7" });
    w.setNet(offline);
    expect(await text(await w.page("/day/7"))).toContain("lesson 7");
  });
});
