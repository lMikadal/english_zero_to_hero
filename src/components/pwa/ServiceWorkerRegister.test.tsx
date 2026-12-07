import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ServiceWorkerRegister } from "./ServiceWorkerRegister";

function fakeServiceWorker() {
  const old = { unregister: vi.fn(async () => true) };
  const sw = {
    register: vi.fn(async () => ({})),
    getRegistrations: vi.fn(async () => [old]),
  };
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: sw });
  return { sw, old };
}

afterEach(() => {
  vi.unstubAllEnvs();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("ServiceWorkerRegister", () => {
  it("renders nothing", () => {
    fakeServiceWorker();
    const { container } = render(<ServiceWorkerRegister enabled />);
    expect(container.innerHTML).toBe("");
  });

  it("registers /sw.js for scope / in a production build, telling the browser never to use its HTTP cache for the script", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { sw } = fakeServiceWorker();
    render(<ServiceWorkerRegister enabled />);
    await waitFor(() => expect(sw.register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" }));
  });

  it("never registers outside a production build (next dev: it would fight Fast Refresh)", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const { sw } = fakeServiceWorker();
    render(<ServiceWorkerRegister enabled />);
    await new Promise((r) => setTimeout(r, 0));
    expect(sw.register).not.toHaveBeenCalled();
    expect(sw.getRegistrations).not.toHaveBeenCalled();
  });

  it("kill switch: does not register, and unregisters a worker this device already has", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { sw, old } = fakeServiceWorker();
    render(<ServiceWorkerRegister enabled={false} />);
    await waitFor(() => expect(old.unregister).toHaveBeenCalled());
    expect(sw.register).not.toHaveBeenCalled();
  });

  it("does nothing (and does not throw) in a browser without service workers, or when registering fails", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => render(<ServiceWorkerRegister enabled />)).not.toThrow();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { sw } = fakeServiceWorker();
    sw.register.mockRejectedValueOnce(new Error("SecurityError"));
    render(<ServiceWorkerRegister enabled />);
    await waitFor(() => expect(warn).toHaveBeenCalled());
    warn.mockRestore();
  });
});
