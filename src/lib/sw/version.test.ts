// @vitest-environment node
// The worker's version is a build id that next.config.ts makes anew for every build (env EZH_BUILD_ID, inlined at build time).
import { describe, expect, it, vi } from "vitest";

describe("build id", () => {
  it("next.config.ts makes a new id each time it is loaded (= each build) and exposes it as EZH_BUILD_ID", async () => {
    const a = (await import("../../../next.config")).default;
    vi.resetModules();
    const b = (await import("../../../next.config")).default;
    expect(a.env?.EZH_BUILD_ID).toMatch(/^[\w-]{8,}$/);
    expect(b.env?.EZH_BUILD_ID).toMatch(/^[\w-]{8,}$/);
    expect(a.env?.EZH_BUILD_ID).not.toBe(b.env?.EZH_BUILD_ID);
  });

  it("SW_VERSION is EZH_BUILD_ID, or 'dev' outside a build", async () => {
    vi.resetModules();
    vi.stubEnv("EZH_BUILD_ID", "20261207-abc");
    expect((await import("./version")).SW_VERSION).toBe("20261207-abc");
    vi.resetModules();
    vi.stubEnv("EZH_BUILD_ID", "");
    expect((await import("./version")).SW_VERSION).toBe("dev");
    vi.unstubAllEnvs();
  });

  it("refuses to load in a production build without an id (every build would otherwise serve the same /sw.js and no device would update)", async () => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EZH_BUILD_ID", "");
    await expect(import("./version")).rejects.toThrow(/EZH_BUILD_ID/);
    vi.unstubAllEnvs();
  });
});
