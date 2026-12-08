import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WarmLesson } from "./WarmLesson";

const postMessage = vi.fn();
function worker(active: { postMessage: typeof postMessage } | null) {
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve({ active }) } });
}
afterEach(() => {
  postMessage.mockReset();
  vi.unstubAllEnvs();
  Reflect.deleteProperty(navigator, "serviceWorker");
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
});

describe("WarmLesson", () => {
  it("asks the active worker to store today's lesson, once, and shows nothing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    worker({ postMessage });
    const { container, rerender } = render(<WarmLesson day={12} />);
    await waitFor(() => expect(postMessage).toHaveBeenCalledWith({ type: "ezh-warm", url: "/day/12" }));
    rerender(<WarmLesson day={12} />);
    await Promise.resolve();
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();
  });

  it("does nothing offline, without a worker, without an active worker, or outside a production build", async () => {
    vi.stubEnv("NODE_ENV", "production");
    worker({ postMessage });
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    render(<WarmLesson day={3} />);
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    Reflect.deleteProperty(navigator, "serviceWorker");
    render(<WarmLesson day={3} />);
    worker(null);
    render(<WarmLesson day={3} />);
    vi.stubEnv("NODE_ENV", "development");
    worker({ postMessage });
    render(<WarmLesson day={3} />);
    await new Promise((r) => setTimeout(r, 10));
    expect(postMessage).not.toHaveBeenCalled();
  });
});
