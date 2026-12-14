// /login (docs/plans/login-plan.md I, B "ช่วงระหว่าง deploy กับการสร้างบัญชีแรก"): with no account that has a password the
// page is the first-run screen with the exact command and NO form; otherwise the form, with a safe `next`.
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/components/auth/LoginForm";
import { DbErrorScreen } from "@/components/ui/DbErrorScreen";

const ready = vi.hoisted(() => ({ value: true as boolean | Error }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/auth/accounts", () => ({
  hasAnyLogin: async () => {
    if (ready.value instanceof Error) throw ready.value;
    return ready.value;
  },
}));

const { default: LoginPage } = await import("./page");
const { FirstRunScreen, FIRST_RUN_TEXT } = await import("./FirstRunScreen");

type El = { type: unknown; props: Record<string, unknown> };
const page = async (next?: string | string[]) => (await LoginPage({ searchParams: Promise.resolve(next === undefined ? {} : { next }) })) as unknown as El;

beforeEach(() => {
  ready.value = true;
});

describe("/login", () => {
  it("shows the form with the asked-for page as next", async () => {
    const el = await page("/day/3");
    expect(el.type).toBe(LoginForm);
    expect(el.props.next).toBe("/day/3");
  });
  it.each(["//evil.example", "https://evil.example", "/\\evil.example", "%2F%2Fevil.example"])("never passes an outside address (%s) on: next is /", async (raw) => {
    expect((await page(raw)).props.next).toBe("/");
  });
  it("no next: home", async () => {
    expect((await page()).props.next).toBe("/");
  });
  it("no account has a password yet: the first-run screen, not the form", async () => {
    ready.value = false;
    expect((await page("/day/3")).type).toBe(FirstRunScreen);
  });
  it("the database cannot be reached: the database screen (with a retry of /login), never the form or a redirect", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    ready.value = Object.assign(new Error("down"), { code: "ECONNREFUSED" });
    const el = await page("/day/3");
    expect(el.type).toBe(DbErrorScreen);
    expect(el.props.retryHref).toBe("/login?next=%2Fday%2F3");
    log.mockRestore();
  });
});

describe("FirstRunScreen", () => {
  it("names the exact command, says the old data is in that account, and has no field at all", () => {
    const { container } = render(<FirstRunScreen />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("ยังไม่ได้ตั้งบัญชี");
    expect(screen.getByText("make prod-user-owner").tagName).toBe("CODE");
    expect(screen.getByText(FIRST_RUN_TEXT.how)).toBeTruthy();
    expect(screen.getByText(FIRST_RUN_TEXT.data)).toBeTruthy();
    expect(container.querySelectorAll("input, form")).toHaveLength(0);
    expect(screen.getByRole("link", { name: "ลองใหม่" }).getAttribute("href")).toBe("/login");
  });
});

// review 2026-12-14: before the form's script runs, a native GET submit would put the fields in the address (history, logs,
// the Tailscale proxy). The form cannot do that any more (LoginForm.test.tsx), and if such an address ever arrives anyway
// the page answers with a redirect to a clean /login that keeps only a safe next.
describe("/login with the fields in the query", () => {
  const redirectOf = async (q: Record<string, string>) => {
    try {
      await LoginPage({ searchParams: Promise.resolve(q) });
    } catch (e) {
      return (e as { digest?: string }).digest ?? String(e);
    }
    return "rendered";
  };
  it.each([
    [{ username: "Pim", password: "a long secret" }, "/login"],
    [{ password: "a long secret" }, "/login"],
    [{ username: "Pim" }, "/login"],
    [{ username: "Pim", password: "x", next: "/day/3" }, "/login?next=%2Fday%2F3"],
    [{ password: "x", next: "//evil.example" }, "/login"],
  ])("%j -> redirect to %s", async (q, to) => {
    const digest = await redirectOf(q);
    expect(digest.startsWith(`NEXT_REDIRECT;replace;${to};`), digest).toBe(true);
    expect(digest).not.toContain("secret");
  });
  it("a plain next is not redirected", async () => {
    expect(await redirectOf({ next: "/day/3" })).toBe("rendered");
  });
});
