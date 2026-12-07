// @vitest-environment node
// /sw.js: the service worker script, served by the app itself (docs/ARCHITECTURE.md 3.2). SERVICE_WORKER=off is the kill switch.
import { afterEach, describe, expect, it, vi } from "vitest";
import { serviceWorkerScript } from "@/lib/sw/script";
import { SW_VERSION } from "@/lib/sw/version";
import { GET, dynamic } from "./route";

afterEach(() => vi.unstubAllEnvs());

describe("GET /sw.js", () => {
  it("serves the worker of this build as JavaScript that the browser must revalidate every time, for scope /", async () => {
    const r = GET();
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/^text\/javascript/);
    expect(r.headers.get("cache-control")).toBe("no-cache");
    expect(r.headers.get("service-worker-allowed")).toBe("/");
    expect(await r.text()).toBe(serviceWorkerScript({ version: SW_VERSION, enabled: true }));
  });

  it("reads the kill switch on every request (not frozen at build time)", async () => {
    expect(dynamic).toBe("force-dynamic");
    vi.stubEnv("SERVICE_WORKER", "off");
    expect(await GET().text()).toBe(serviceWorkerScript({ version: SW_VERSION, enabled: false }));
  });
});
