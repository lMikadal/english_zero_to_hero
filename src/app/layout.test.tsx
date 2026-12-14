import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RootLayout from "./layout";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined, purge: false }));
const learner = vi.hoisted(() => ({ value: null as { id: string; name: string } | null, calls: 0 }));
vi.mock("@/lib/server/current-user", () => ({
  layoutLearner: async () => {
    learner.calls++;
    return learner.value;
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) =>
      n === "ezh-theme" && jar.value ? { name: n, value: jar.value } : n === "ezh_purge_required" && jar.purge ? { name: n, value: "1" } : undefined,
  }),
}));

const attr = async () => {
  const html = (await RootLayout({ children: null })) as { props: Record<string, unknown> };
  return html.props["data-theme"];
};

describe("RootLayout theme", () => {
  beforeEach(() => {
    jar.value = undefined;
  });
  it("puts the cookie's theme on <html data-theme> so the first paint is right", async () => {
    jar.value = "dark";
    expect(await attr()).toBe("dark");
    jar.value = "light";
    expect(await attr()).toBe("light");
  });
  it("is system without a cookie or with a bad one", async () => {
    expect(await attr()).toBe("system");
    jar.value = "bogus";
    expect(await attr()).toBe("system");
  });
});

// The service worker (docs/ARCHITECTURE.md 3.2): every page carries the registration; SERVICE_WORKER=off (read per request)
// tells it to unregister instead.
describe("RootLayout service worker", () => {
  type El = { type: unknown; props: { children?: unknown; enabled?: boolean } };
  const register = async () => {
    const { ServiceWorkerRegister } = await import("@/components/pwa/ServiceWorkerRegister");
    const html = (await RootLayout({ children: null })) as unknown as El;
    const body = html.props.children as El;
    const kids = ([] as unknown[]).concat(body.props.children) as El[];
    return kids.find((k) => k && typeof k === "object" && k.type === ServiceWorkerRegister);
  };
  afterEach(() => vi.unstubAllEnvs());

  it("registers it on every page by default", async () => {
    expect((await register())?.props.enabled).toBe(true);
  });

  it("passes the kill switch down when SERVICE_WORKER=off", async () => {
    vi.stubEnv("SERVICE_WORKER", "off");
    expect((await register())?.props.enabled).toBe(false);
  });
});

// The offline queue (docs/ARCHITECTURE.md 5.1): every page mounts it, so a queue an earlier session left is restored and
// sent whichever page the learner opens first.
describe("RootLayout offline queue", () => {
  it("mounts OfflineQueue in the body of every page, wrapping the page so the learner is bound before the page renders", async () => {
    type El = { type: unknown; props: { children?: unknown; learner?: unknown } };
    const { OfflineQueue } = await import("@/components/pwa/OfflineQueue");
    const page = { type: "main", props: {} };
    const html = (await RootLayout({ children: page as never })) as unknown as El;
    const kids = ([] as unknown[]).concat((html.props.children as El).props.children) as El[];
    const queue = kids.find((k) => k && typeof k === "object" && k.type === OfflineQueue);
    expect(queue).toBeDefined();
    // inside it, the purge gate (review 2026-12-14), and inside that the page
    const { PurgeGate } = await import("@/components/pwa/PurgeGate");
    const gate = queue!.props.children as El;
    expect(gate.type).toBe(PurgeGate);
    expect(gate.props.children).toBe(page);
  });

  // login plan F.2 / PR 4: the page's learner comes from the session (id + name), through layoutLearner(), which is null on
  // the public pages (/login, /~offline) without asking the database (src/lib/server/current-user.test.ts)
  it("passes the signed-in learner from the session", async () => {
    type El = { type: unknown; props: { children?: unknown; learner?: unknown } };
    const { OfflineQueue } = await import("@/components/pwa/OfflineQueue");
    learner.value = { id: "local", name: "Pim" };
    const html = (await RootLayout({ children: null })) as unknown as El;
    const kids = ([] as unknown[]).concat((html.props.children as El).props.children) as El[];
    expect(kids.find((k) => k && typeof k === "object" && k.type === OfflineQueue)?.props.learner).toEqual({ id: "local", name: "Pim" });
  });
  it("passes null (nobody signed in: the queue sends nothing) on a public page", async () => {
    type El = { type: unknown; props: { children?: unknown; learner?: unknown } };
    const { OfflineQueue } = await import("@/components/pwa/OfflineQueue");
    learner.value = null;
    const html = (await RootLayout({ children: null })) as unknown as El;
    const kids = ([] as unknown[]).concat((html.props.children as El).props.children) as El[];
    expect(kids.find((k) => k && typeof k === "object" && k.type === OfflineQueue)?.props.learner).toBeNull();
  });
  // review 2026-12-14: a device whose purge failed shows nothing of the app until a purge succeeds (PurgeGate)
  it("tells the purge gate whether the flag is set and whether anyone is signed in", async () => {
    type El = { type: unknown; props: Record<string, unknown> };
    const { OfflineQueue } = await import("@/components/pwa/OfflineQueue");
    const gateOf = async () => {
      const html = (await RootLayout({ children: null })) as unknown as El;
      const kids = ([] as unknown[]).concat((html.props.children as El).props.children) as El[];
      return (kids.find((k) => k && typeof k === "object" && k.type === OfflineQueue)!.props.children as El).props;
    };
    learner.value = { id: "local", name: "Pim" };
    jar.purge = true;
    expect(await gateOf()).toMatchObject({ active: true, required: true });
    jar.purge = false;
    expect(await gateOf()).toMatchObject({ active: true, required: false });
    learner.value = null;
    expect(await gateOf()).toMatchObject({ active: false });
  });
  it("mounts the back-button guard, armed only for a signed-in page", async () => {
    type El = { type: unknown; props: Record<string, unknown> };
    const { BfcacheGuard } = await import("@/components/pwa/BfcacheGuard");
    learner.value = { id: "local", name: "Pim" };
    const html = (await RootLayout({ children: null })) as unknown as El;
    const kids = ([] as unknown[]).concat((html.props.children as El).props.children) as El[];
    expect(kids.find((k) => k && typeof k === "object" && k.type === BfcacheGuard)?.props.signedIn).toBe(true);
  });
  it("no longer hard-codes the local learner", async () => {
    const fs = await import("node:fs");
    expect(fs.readFileSync("src/app/layout.tsx", "utf8")).not.toMatch(/LOCAL_LEARNER/);
  });
});

// Without viewport-fit=cover iOS reports env(safe-area-inset-bottom) as 0, so every bottom bar's
// pb-[max(…,env(safe-area-inset-bottom))] never clears the home indicator (docs/PLAN.md follow-up).
describe("RootLayout viewport", () => {
  it("asks for viewport-fit=cover so the bottom safe area is reported", async () => {
    const mod = await import("./layout");
    expect(mod.viewport).toMatchObject({ width: "device-width", initialScale: 1, viewportFit: "cover" });
  });

  it("colours the browser UI with the page background of each theme", async () => {
    const mod = await import("./layout");
    const { DARK, LIGHT } = await import("@/lib/pwa/brand-colors");
    expect(mod.viewport.themeColor).toEqual([
      { media: "(prefers-color-scheme: light)", color: LIGHT.bg },
      { media: "(prefers-color-scheme: dark)", color: DARK.bg },
    ]);
  });
});

// Installed from Safari on the home screen. Status bar "default" (NOT black-translucent): the pages have no top
// safe-area padding, so a translucent bar would sit over the content.
describe("RootLayout home-screen app metadata", () => {
  it("is a capable web app with its short title and the default status bar", async () => {
    const mod = await import("./layout");
    expect(mod.metadata.appleWebApp).toEqual({ capable: true, title: "EZH", statusBarStyle: "default" });
  });
});
