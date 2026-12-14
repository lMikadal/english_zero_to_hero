// @vitest-environment node
// The page side of the worker's "generation" purge (docs/plans/login-plan.md F.3): login and logout (PR 4) wait for it
// before going on. It must never hang the page: no worker = nothing to clear; a worker that does not answer (an older build
// that does not know "ezh-purge": iPhones keep old workers and pages alive) = go on after 3 s and log.
import { afterEach, describe, expect, it, vi } from "vitest";
import { PURGE_TIMEOUT_MS, purgePageCaches } from "./purge";

type Port = { postMessage(m: unknown): void };
const worker = (answer: (port: Port) => void) => ({
  postMessage: vi.fn((msg: unknown, transfer: Port[]) => {
    expect(msg).toEqual({ type: "ezh-purge" });
    answer(transfer[0]);
  }),
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("purgePageCaches", () => {
  it("asks the controlling worker over a MessageChannel and resolves when it answers done", async () => {
    const w = worker((port) => port.postMessage("done"));
    expect(await purgePageCaches({ container: { controller: w } })).toBe("done");
    expect(w.postMessage).toHaveBeenCalledTimes(1);
  });

  it("no service worker on this page: nothing to clear", async () => {
    expect(await purgePageCaches({ container: { controller: null } })).toBe("no-worker");
    expect(await purgePageCaches({ container: undefined })).toBe("no-worker");
  });

  it(`a worker that never answers (an older build): goes on after ${PURGE_TIMEOUT_MS} ms and logs`, async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const p = purgePageCaches({ container: { controller: worker(() => {}) } });
    await vi.advanceTimersByTimeAsync(PURGE_TIMEOUT_MS);
    expect(await p).toBe("timeout");
    expect(warn).toHaveBeenCalled();
    expect(PURGE_TIMEOUT_MS).toBe(3_000);
  });

  it("a worker that reports a failure, or posting that throws: goes on, logged", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await purgePageCaches({ container: { controller: worker((port) => port.postMessage("failed")) } })).toBe("failed");
    const throwing = { postMessage: () => { throw new Error("detached"); } };
    expect(await purgePageCaches({ container: { controller: throwing } })).toBe("failed");
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
