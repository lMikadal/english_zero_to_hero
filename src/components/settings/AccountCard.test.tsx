// /settings "บัญชี" (docs/plans/login-plan.md I, F.4): who is signed in, and signing out of this device. Answers still
// waiting in the offline queue are KEPT (they go out when this learner signs in here again) and the learner is told how
// many; then the worker's copies are purged and /login is a full page load.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PurgeResult } from "@/lib/sw/purge";
import { AccountCard, ACCOUNT_TEXT, pendingOnSignOutText, type AccountDeps } from "./AccountCard";
import { SIGNED_OUT_KEY } from "@/components/pwa/BfcacheGuard";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function deps(over: Partial<AccountDeps> = {}) {
  const order: string[] = [];
  const d: AccountDeps = {
    logout: vi.fn(async () => {
      order.push("logout");
      return json(200, { ok: true });
    }),
    purge: vi.fn(async (): Promise<PurgeResult> => {
      order.push("purge");
      return "done";
    }),
    navigate: vi.fn((url: string) => void order.push(`navigate ${url}`)),
    pending: 0,
    ...over,
  };
  return { d, order };
}

const signOut = () => screen.getByRole("button", { name: "ออกจากระบบ" });
/** the "signed in as" line, whose Latin part sits in its own lang="en" span */
const accountLine = (container: HTMLElement) => container.querySelector("[data-account-name]")?.textContent;

afterEach(() => {
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  sessionStorage.clear();
});

describe("AccountCard", () => {
  it("says who is signed in, with the owner's mark", () => {
    const { container } = render(<AccountCard name="Pim" isOwner deps={deps().d} />);
    expect(accountLine(container)).toBe("เข้าสู่ระบบในชื่อ Pim");
    expect(container.querySelector('[lang="en"]')?.textContent).toBe("Pim");
    expect(screen.getByText("เจ้าของ")).toBeTruthy();
  });
  it("no owner's mark for another learner", () => {
    render(<AccountCard name="Ploy" isOwner={false} deps={deps().d} />);
    expect(screen.queryByText("เจ้าของ")).toBeNull();
  });

  it("nothing waiting: signs out on the server, purges, clears this tab's search, then a full load of /login", async () => {
    sessionStorage.setItem("words:last-query", "cat");
    const { d, order } = deps();
    render(<AccountCard name="Pim" isOwner deps={d} />);
    await act(async () => {
      fireEvent.click(signOut());
    });
    await waitFor(() => expect(d.navigate).toHaveBeenCalledWith("/login"));
    expect(order).toEqual(["logout", "purge", "navigate /login"]);
    // this tab's search is gone; only the mark for the back-button guard is left (BfcacheGuard)
    expect(sessionStorage.getItem("words:last-query")).toBeNull();
    expect(Object.keys(sessionStorage)).toEqual([SIGNED_OUT_KEY]);
  });

  it("answers waiting: first says how many stay on the device, signs out only on the second tap, and keeps them", async () => {
    const { d } = deps({ pending: 3 });
    render(<AccountCard name="Pim" isOwner deps={d} />);
    await act(async () => {
      fireEvent.click(signOut());
    });
    expect(d.logout).not.toHaveBeenCalled();
    expect(screen.getByText(pendingOnSignOutText(3))).toBeTruthy();
    expect(pendingOnSignOutText(3)).toBe("มี 3 รายการยังไม่ได้ส่ง จะส่งเมื่อคุณเข้าสู่ระบบอีกครั้งในเครื่องนี้");
    fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));
    expect(screen.queryByText(pendingOnSignOutText(3))).toBeNull();
    await act(async () => {
      fireEvent.click(signOut());
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ออกจากระบบเลย" }));
    });
    await waitFor(() => expect(d.navigate).toHaveBeenCalledWith("/login"));
  });

  it("already signed out on the server (401): goes on to /login all the same", async () => {
    const { d } = deps({ logout: vi.fn(async () => json(401, { error: "signed_out" })) });
    render(<AccountCard name="Pim" isOwner deps={d} />);
    await act(async () => {
      fireEvent.click(signOut());
    });
    await waitFor(() => expect(d.navigate).toHaveBeenCalledWith("/login"));
  });

  it.each([json(503, { error: "database_unavailable" }), json(500, { error: "internal" })])("the server could not sign out (%#): stays, says so, nothing purged", async (res) => {
    const { d } = deps({ logout: vi.fn(async () => res) });
    render(<AccountCard name="Pim" isOwner deps={d} />);
    await act(async () => {
      fireEvent.click(signOut());
    });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(ACCOUNT_TEXT.failed));
    expect(d.purge).not.toHaveBeenCalled();
    expect(d.navigate).not.toHaveBeenCalled();
  });

  it("the app cannot be reached: stays and says so", async () => {
    const { d } = deps({ logout: vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))) });
    render(<AccountCard name="Pim" isOwner deps={d} />);
    await act(async () => {
      fireEvent.click(signOut());
    });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(ACCOUNT_TEXT.failed));
  });

  it("offline: the button is off and says signing out needs the internet", () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    render(<AccountCard name="Pim" isOwner deps={deps().d} />);
    expect((signOut() as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("ออกจากระบบต้องต่ออินเทอร์เน็ต")).toBeTruthy();
  });

  it("buttons are 44px targets", () => {
    const { container } = render(<AccountCard name="Pim" isOwner deps={deps({ pending: 1 }).d} />);
    fireEvent.click(signOut());
    for (const b of container.querySelectorAll("button")) expect(b.className).toMatch(/\bmin-h-(11|12)\b/);
  });
});
