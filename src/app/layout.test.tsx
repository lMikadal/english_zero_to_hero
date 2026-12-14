import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RootLayout from "./layout";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (n === "ezh-theme" && jar.value ? { name: n, value: jar.value } : undefined) }),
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
    expect(queue!.props.children).toBe(page);
  });

  // login plan F.2 / PR 3: before login exists the page always belongs to the local learner, and the layout must not touch
  // the database for it (the offline page /~offline renders in this layout too).
  it("passes the local learner (no database call)", async () => {
    type El = { type: unknown; props: { children?: unknown; learner?: unknown } };
    const { OfflineQueue } = await import("@/components/pwa/OfflineQueue");
    const { LOCAL_LEARNER } = await import("@/lib/api-client/learner");
    const html = (await RootLayout({ children: null })) as unknown as El;
    const kids = ([] as unknown[]).concat((html.props.children as El).props.children) as El[];
    expect(kids.find((k) => k && typeof k === "object" && k.type === OfflineQueue)?.props.learner).toEqual(LOCAL_LEARNER);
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
