// Back button after signing out (review 2026-12-14): a page the browser restores from its back/forward cache never asked
// the server, so it could show the signed-out learner's page. After a sign-out in this tab, such a restore reloads (the
// proxy then sends it to /login).
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BfcacheGuard, SIGNED_OUT_KEY } from "./BfcacheGuard";

const show = (persisted: boolean) => {
  const e = new Event("pageshow") as PageTransitionEvent;
  Object.defineProperty(e, "persisted", { value: persisted });
  window.dispatchEvent(e);
};

afterEach(() => sessionStorage.clear());

describe("BfcacheGuard", () => {
  it("reloads a page restored from the back/forward cache after a sign-out in this tab", () => {
    const reload = vi.fn();
    sessionStorage.setItem(SIGNED_OUT_KEY, "1");
    render(<BfcacheGuard signedIn reload={reload} />);
    show(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("does nothing on an ordinary page show, without a sign-out, or on a public page", () => {
    const reload = vi.fn();
    sessionStorage.setItem(SIGNED_OUT_KEY, "1");
    const a = render(<BfcacheGuard signedIn reload={reload} />);
    show(false);
    a.unmount();
    sessionStorage.clear();
    const b = render(<BfcacheGuard signedIn reload={reload} />);
    show(true);
    b.unmount();
    sessionStorage.setItem(SIGNED_OUT_KEY, "1");
    render(<BfcacheGuard signedIn={false} reload={reload} />);
    show(true);
    expect(reload).not.toHaveBeenCalled();
  });
});
