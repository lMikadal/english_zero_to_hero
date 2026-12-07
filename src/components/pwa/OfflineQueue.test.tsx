import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HttpSink } from "@/lib/offline/http-sink";
import { OfflineQueue } from "./OfflineQueue";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const shared = vi.hoisted(() => ({ created: 0, listeners: [] as (() => void)[] }));
vi.mock("@/lib/offline/http-sink", () => ({
  getSyncSink: () => {
    shared.created += 1;
    return { onRestoredSent: (cb: () => void) => (shared.listeners.push(cb), () => void shared.listeners.splice(shared.listeners.indexOf(cb), 1)) };
  },
}));

afterEach(() => {
  refresh.mockReset();
  shared.created = 0;
  shared.listeners.length = 0;
});

// Mounted in the root layout (src/app/layout.tsx): whatever page the learner opens first creates the shared queue, which
// restores what an earlier session left (docs/ARCHITECTURE.md 5.1) and sends it.
describe("OfflineQueue", () => {
  it("creates the shared sink on mount, renders nothing", () => {
    const { container } = render(<OfflineQueue />);
    expect(shared.created).toBe(1);
    expect(container).toBeEmptyDOMElement();
  });

  it("refreshes the server-rendered page once after the restored items were sent, not again", () => {
    render(<OfflineQueue />);
    expect(refresh).not.toHaveBeenCalled();
    shared.listeners.forEach((cb) => cb());
    expect(refresh).toHaveBeenCalledTimes(1);
    shared.listeners.forEach((cb) => cb());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("uses a sink it is given and unsubscribes on unmount", () => {
    const listeners = new Set<() => void>();
    const sink = { onRestoredSent: (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb)) } as Pick<HttpSink, "onRestoredSent">;
    const view = render(<OfflineQueue sink={sink} />);
    expect(shared.created).toBe(0);
    expect(listeners.size).toBe(1);
    view.unmount();
    expect(listeners.size).toBe(0);
  });
});
