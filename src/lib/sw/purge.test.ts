// @vitest-environment node
// The page side of the worker's "generation" purge (docs/plans/login-plan.md F.3): login and logout (PR 4) wait for it
// before going on. It must never hang the page: no worker = nothing to clear; a worker that does not answer (an older build
// that does not know "ezh-purge": iPhones keep old workers and pages alive) or answers "failed" = the page clears what it
// can itself (unregisters the worker, deletes every ezh-* cache). Only when that fails too is the result "not-purged", and
// PR 4 must then NOT go on to show the next learner anything (the plan, L.3).
import { afterEach, describe, expect, it, vi } from "vitest";
import { PURGE_TIMEOUT_MS, purgePageCaches } from "./purge";

type Port = { postMessage(m: unknown): void };
const worker = (answer: (port: Port) => void) => ({
  postMessage: vi.fn((msg: unknown, transfer: Port[]) => {
    expect(msg).toEqual({ type: "ezh-purge" });
    answer(transfer[0]);
  }),
});

/** A page's service-worker container and Cache Storage, with what the fallback did. */
function page(controller: ReturnType<typeof worker> | { postMessage(): void } | null, o: { failCaches?: boolean } = {}) {
  const unregister = vi.fn(async () => true);
  const names = new Set(["ezh-b1-pages-0", "ezh-b1-static", "other-app"]);
  const caches = {
    keys: vi.fn(async () => {
      if (o.failCaches) throw new Error("storage unavailable");
      return [...names];
    }),
    delete: vi.fn(async (n: string) => names.delete(n)),
  };
  return { container: { controller, getRegistrations: async () => [{ unregister }] }, caches, unregister, names };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("purgePageCaches", () => {
  it("asks the controlling worker over a MessageChannel and resolves when it answers done; the page clears nothing itself", async () => {
    const w = worker((port) => port.postMessage("done"));
    const p = page(w);
    expect(await purgePageCaches(p)).toBe("done");
    expect(w.postMessage).toHaveBeenCalledTimes(1);
    expect(p.unregister).not.toHaveBeenCalled();
    expect(p.caches.delete).not.toHaveBeenCalled();
  });

  it("no service worker on this page: nothing serves copies", async () => {
    expect(await purgePageCaches(page(null))).toBe("no-worker");
    expect(await purgePageCaches({ container: undefined, caches: undefined })).toBe("no-worker");
  });

  it(`a worker that never answers (an older build): after ${PURGE_TIMEOUT_MS} ms the page unregisters it and deletes every ezh-* cache`, async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const p = page(worker(() => {}));
    const result = purgePageCaches(p);
    await vi.advanceTimersByTimeAsync(PURGE_TIMEOUT_MS);
    expect(await result).toBe("cleared-by-page");
    expect(p.unregister).toHaveBeenCalled();
    expect([...p.names]).toEqual(["other-app"]);
    expect(warn).toHaveBeenCalled();
    expect(PURGE_TIMEOUT_MS).toBe(3_000);
  });

  it("a worker that answers failed, or posting that throws: the same fallback", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const failed = page(worker((port) => port.postMessage("failed")));
    expect(await purgePageCaches(failed)).toBe("cleared-by-page");
    expect([...failed.names]).toEqual(["other-app"]);
    const throwing = page({ postMessage: () => { throw new Error("detached"); } });
    expect(await purgePageCaches(throwing)).toBe("cleared-by-page");
    expect(throwing.unregister).toHaveBeenCalled();
  });

  it("when the page cannot clear either: not-purged (the caller must not go on)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await purgePageCaches(page(worker((port) => port.postMessage("failed")), { failCaches: true }))).toBe("not-purged");
  });
});
