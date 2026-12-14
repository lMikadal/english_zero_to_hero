import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HttpSink } from "@/lib/offline/http-sink";
import { LOCAL_LEARNER, pageLearner, resetPageLearnerForTests } from "@/lib/api-client/learner";
import { OfflineQueue } from "./OfflineQueue";

const refresh = vi.fn();
const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), usePathname: () => nav.path }));
const shared = vi.hoisted(() => ({ created: 0, listeners: [] as (() => void)[] }));
vi.mock("@/lib/offline/http-sink", () => ({
  getSyncSink: () => {
    shared.created += 1;
    return { onRestoredSent: (cb: () => void) => (shared.listeners.push(cb), () => void shared.listeners.splice(shared.listeners.indexOf(cb), 1)) };
  },
}));

afterEach(() => {
  resetPageLearnerForTests();
  nav.path = "/";
  refresh.mockReset();
  shared.created = 0;
  shared.listeners.length = 0;
});

// Mounted in the root layout (src/app/layout.tsx): whatever page the learner opens first creates the shared queue, which
// restores what an earlier session left (docs/ARCHITECTURE.md 5.1) and sends it.
describe("OfflineQueue", () => {
  it("creates the shared sink on mount, renders nothing", () => {
    const { container } = render(<OfflineQueue learner={LOCAL_LEARNER} />);
    expect(shared.created).toBe(1);
    expect(container).toBeEmptyDOMElement();
  });

  it("refreshes the server-rendered page once after the restored items were sent, not again", () => {
    render(<OfflineQueue learner={LOCAL_LEARNER} />);
    expect(refresh).not.toHaveBeenCalled();
    shared.listeners.forEach((cb) => cb());
    expect(refresh).toHaveBeenCalledTimes(1);
    shared.listeners.forEach((cb) => cb());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("uses a sink it is given and unsubscribes on unmount", () => {
    const listeners = new Set<() => void>();
    const sink = { onRestoredSent: (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb)) } as Pick<HttpSink, "onRestoredSent">;
    const view = render(<OfflineQueue learner={LOCAL_LEARNER} sink={sink} />);
    expect(shared.created).toBe(0);
    expect(listeners.size).toBe(1);
    view.unmount();
    expect(listeners.size).toBe(0);
  });
});

// Review item 5: a refresh rebuilds the page from the server. Only the four menu pages of src/app/(main)/ are safe to
// rebuild under the learner; a drill, retest, lesson or checkpoint page could swap its items mid-use.
describe("OfflineQueue: where it refreshes", () => {
  for (const path of ["/", "/practice", "/progress", "/settings"]) {
    it(`refreshes on the menu page ${path}`, () => {
      nav.path = path;
      render(<OfflineQueue learner={LOCAL_LEARNER} />);
      shared.listeners.forEach((cb) => cb());
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  }
  for (const path of ["/day/2", "/weak-points/drill/listening", "/checkpoint/30", "/review", "/bonus", "/install", "/practice/x", "/~offline"]) {
    it(`does nothing on ${path}`, () => {
      nav.path = path;
      render(<OfflineQueue learner={LOCAL_LEARNER} />);
      shared.listeners.forEach((cb) => cb());
      expect(refresh).not.toHaveBeenCalled();
    });
  }

  it("decides by the page shown when the restored items were answered, not the page it was mounted on", () => {
    nav.path = "/day/2";
    const view = render(<OfflineQueue learner={LOCAL_LEARNER} />);
    nav.path = "/";
    view.rerender(<OfflineQueue learner={LOCAL_LEARNER} />);
    shared.listeners.forEach((cb) => cb());
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

// docs/plans/login-plan.md F.2: the root layout says whose page this is; OfflineQueue binds it BEFORE anything on the page
// renders (it wraps the page), so the first getSyncSink() of any component already belongs to that learner.
describe("OfflineQueue: the page's learner", () => {
  it("binds the learner before its children render, and renders them unchanged", () => {
    const seen: unknown[] = [];
    function Child() {
      seen.push(pageLearner());
      return <p>child</p>;
    }
    const b = { id: "b2", name: "บี" };
    const { container } = render(<OfflineQueue learner={b}><Child /></OfflineQueue>);
    expect(seen[0]).toEqual(b);
    expect(container.innerHTML).toBe("<p>child</p>");
  });

  it("null (nobody signed in) is bound as null", () => {
    let seen: unknown = "unset";
    function Child() {
      seen = pageLearner();
      return null;
    }
    render(<OfflineQueue learner={null}><Child /></OfflineQueue>);
    expect(seen).toBeNull();
  });
});
