// The rule for a device whose purge failed (review 2026-12-14): while the purge flag is set, a signed-in page shows
// nothing of the app; it purges first, and only after a successful purge clears the flag and loads the page again.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PurgeResult } from "@/lib/sw/purge";
import { PURGE_GATE_TEXT, PurgeGate, type PurgeGateDeps } from "./PurgeGate";

function deps(result: PurgeResult | PurgeResult[] = "done", flag = true) {
  const results = Array.isArray(result) ? [...result] : [result];
  const state = { flag };
  const d: PurgeGateDeps & { purge: ReturnType<typeof vi.fn>; reload: ReturnType<typeof vi.fn> } = {
    purge: vi.fn(async () => results.shift() ?? "done"),
    reload: vi.fn(),
    flag: { get: () => state.flag, clear: vi.fn(() => void (state.flag = false)) },
  } as never;
  return { d, state };
}

const App = () => <p>the learner&apos;s page</p>;

describe("PurgeGate", () => {
  it("no flag: the page as usual, no purge", () => {
    const { d } = deps("done", false);
    render(<PurgeGate active required={false} deps={d}><App /></PurgeGate>);
    expect(screen.getByText("the learner's page")).toBeTruthy();
    expect(d.purge).not.toHaveBeenCalled();
  });
  it("flagged by the server: nothing of the page, a purge, then the flag cleared and a reload", async () => {
    const { d } = deps("done", false);
    render(<PurgeGate active required deps={d}><App /></PurgeGate>);
    expect(screen.queryByText("the learner's page")).toBeNull();
    expect(screen.getByText(PURGE_GATE_TEXT.working)).toBeTruthy();
    await waitFor(() => expect(d.reload).toHaveBeenCalled());
    expect(d.flag.clear).toHaveBeenCalled();
  });
  it("flagged only in the browser (a copy the worker served): the page is replaced the same way", async () => {
    const { d } = deps("no-worker", true);
    render(<PurgeGate active required={false} deps={d}><App /></PurgeGate>);
    expect(screen.queryByText("the learner's page")).toBeNull();
    await waitFor(() => expect(d.reload).toHaveBeenCalled());
  });
  it("the purge fails: stays closed, says so, the flag stays; ลองใหม่ tries again", async () => {
    const { d } = deps(["not-purged", "done"]);
    render(<PurgeGate active required deps={d}><App /></PurgeGate>);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(PURGE_GATE_TEXT.failed));
    expect(d.flag.clear).not.toHaveBeenCalled();
    expect(d.reload).not.toHaveBeenCalled();
    expect(screen.queryByText("the learner's page")).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" })));
    await waitFor(() => expect(d.reload).toHaveBeenCalled());
    expect(d.purge).toHaveBeenCalledTimes(2);
  });
  it("on a public page (nobody signed in: /login, /~offline) it never blocks", () => {
    const { d } = deps("done", true);
    render(<PurgeGate active={false} required deps={d}><App /></PurgeGate>);
    expect(screen.getByText("the learner's page")).toBeTruthy();
    expect(d.purge).not.toHaveBeenCalled();
  });
});
