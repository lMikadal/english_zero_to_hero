// The page helper of docs/plans/login-plan.md E: a page that catches its database errors must never turn "not signed in"
// into the "cannot reach the database" screen, and must never swallow Next's own redirect / not-found signals.
import { describe, expect, it, vi } from "vitest";
import { notFound, redirect } from "next/navigation";
import { NotSignedInError } from "@/lib/auth/errors";
import { DbErrorScreen } from "@/components/ui/DbErrorScreen";
import { loadErrorScreen, rethrowIfSignedOut } from "./page-errors";

/** What Next's redirect() threw: its digest carries the target. */
function thrown(fn: () => unknown): { digest?: string } | undefined {
  try {
    fn();
  } catch (e) {
    return e as { digest?: string };
  }
  return undefined;
}

describe("rethrowIfSignedOut", () => {
  it("NotSignedInError becomes a redirect to /login with next", () => {
    const e = thrown(() => rethrowIfSignedOut(new NotSignedInError(), "/day/3"));
    expect(e?.digest).toMatch(/^NEXT_REDIRECT;replace;\/login\?next=%2Fday%2F3;307;/);
  });
  it("without a path it goes to /login", () => {
    expect(thrown(() => rethrowIfSignedOut(new NotSignedInError()))?.digest).toMatch(/^NEXT_REDIRECT;replace;\/login;307;/);
  });
  it("a redirect or notFound thrown inside the try is thrown on, not swallowed", () => {
    const r = thrown(() => redirect("/checkpoint/30"));
    expect(thrown(() => rethrowIfSignedOut(r))).toBe(r);
    const n = thrown(() => notFound());
    expect(thrown(() => rethrowIfSignedOut(n))).toBe(n);
  });
  it("any other error returns normally (the page goes on with its own fallback)", () => {
    expect(() => rethrowIfSignedOut(new Error("down"))).not.toThrow();
    expect(() => rethrowIfSignedOut("text")).not.toThrow();
  });
});

describe("loadErrorScreen", () => {
  it("is the database error screen (logged) for a database error", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const el = loadErrorScreen(new Error("down"), "/practice", { underNav: true, log: "Cannot read the finished days:" });
    expect(el.type).toBe(DbErrorScreen);
    expect(el.props).toEqual({ retryHref: "/practice", underNav: true });
    expect(log).toHaveBeenCalledWith("Cannot read the finished days:", expect.any(Error));
    log.mockRestore();
  });
  it("redirects to /login (with the retry address as next) for NotSignedInError instead of the database screen", () => {
    const e = thrown(() => loadErrorScreen(new NotSignedInError(), "/settings"));
    expect(e?.digest).toMatch(/^NEXT_REDIRECT;replace;\/login\?next=%2Fsettings;307;/);
  });
  it("throws a redirect from an inner catch on (the outer catch must not show the database screen for it)", () => {
    const inner = thrown(() => rethrowIfSignedOut(new NotSignedInError(), "/"));
    expect(thrown(() => loadErrorScreen(inner, "/"))).toBe(inner);
  });
});
