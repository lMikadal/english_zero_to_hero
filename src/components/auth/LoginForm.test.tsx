// The sign-in form (docs/plans/login-plan.md I, F.2, F.3, L.3): what the learner sees for every answer of the route, that
// the iPhone keychain can fill and save it, and that after a success it purges the worker's copies FIRST and then does a
// FULL page load (so a paused offline queue starts again), and never goes on when the purge fails.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PurgeResult } from "@/lib/sw/purge";
import { LoginForm, LOGIN_TEXT, throttledText, type LoginFormDeps } from "./LoginForm";

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function deps(over: Partial<LoginFormDeps> = {}) {
  const order: string[] = [];
  const d = {
    post: vi.fn(async () => {
      order.push("post");
      return json(200, { ok: true });
    }),
    purge: vi.fn(async (): Promise<PurgeResult> => {
      order.push("purge");
      return "done";
    }),
    navigate: vi.fn((url: string) => void order.push(`navigate ${url}`)),
    logout: vi.fn(async () => {
      order.push("logout");
      return true;
    }),
    purgeFlag: { set: vi.fn(() => void order.push("flag set")), clear: vi.fn(() => void order.push("flag clear")) },
    insecure: false,
    others: [],
    ...over,
  };
  return { d, order };
}

const nameField = () => screen.getByLabelText("ชื่อ") as HTMLInputElement;
const passwordField = () => screen.getByLabelText("รหัสผ่าน") as HTMLInputElement;
const submit = () => screen.getByRole("button", { name: /^(เข้าสู่ระบบ|กำลังเข้าสู่ระบบ…)$/ });

async function fillAndSend(name = "Pim", password = "a long secret") {
  fireEvent.change(nameField(), { target: { value: name } });
  fireEvent.change(passwordField(), { target: { value: password } });
  await act(async () => {
    fireEvent.click(submit());
  });
}

afterEach(() => {
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
});

describe("LoginForm: the fields", () => {
  it("has a name and a password field the keychain understands, a show/hide button and one submit button", () => {
    render(<LoginForm next="/" deps={deps().d} />);
    const n = nameField();
    expect(n.getAttribute("autocomplete")).toBe("username");
    expect(n.getAttribute("autocapitalize")).toBe("none");
    expect(n.getAttribute("autocorrect")).toBe("off");
    expect(n.getAttribute("spellcheck")).toBe("false");
    expect(n.getAttribute("enterkeyhint")).toBe("next");
    expect(n.getAttribute("name")).toBe("username");
    const p = passwordField();
    expect(p.type).toBe("password");
    expect(p.getAttribute("autocomplete")).toBe("current-password");
    expect(p.getAttribute("autocapitalize")).toBe("none");
    expect(p.getAttribute("enterkeyhint")).toBe("go");
    expect(p.getAttribute("name")).toBe("password");
    expect(submit().getAttribute("type")).toBe("submit");
    expect(screen.getByText(LOGIN_TEXT.forgot)).toBeTruthy();
  });

  it("every field and button is at least 44px tall (min-h-11 or taller)", () => {
    const { container } = render(<LoginForm next="/" deps={deps().d} />);
    for (const el of container.querySelectorAll("input, button")) expect(el.className, el.outerHTML).toMatch(/\bmin-h-(11|12|14)\b/);
  });

  it("shows and hides the password; the toggle says what it will do and never submits", async () => {
    const { d } = deps();
    render(<LoginForm next="/" deps={d} />);
    const toggle = screen.getByRole("button", { name: "แสดงรหัส" });
    expect(toggle.getAttribute("type")).toBe("button");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);
    expect(passwordField().type).toBe("text");
    expect(screen.getByRole("button", { name: "ซ่อนรหัส" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "ซ่อนรหัส" }));
    expect(passwordField().type).toBe("password");
    expect(d.post).not.toHaveBeenCalled();
  });

  it("asks for both fields before sending anything", async () => {
    const { d } = deps();
    render(<LoginForm next="/" deps={d} />);
    await act(async () => {
      fireEvent.click(submit());
    });
    expect(d.post).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(LOGIN_TEXT.empty);
  });
});

describe("LoginForm: success", () => {
  it("sends name and password, purges the worker's copies, THEN loads `next` as a full page load", async () => {
    const { d, order } = deps();
    render(<LoginForm next="/day/3" deps={d} />);
    await fillAndSend("Pim", "a long secret");
    await waitFor(() => expect(d.navigate).toHaveBeenCalled());
    expect(d.post).toHaveBeenCalledWith({ name: "Pim", password: "a long secret" });
    expect(order).toEqual(["post", "purge", "flag clear", "navigate /day/3"]);
  });

  it.each<PurgeResult>(["done", "no-worker", "cleared-by-page"])("goes on when the purge answers %s", async (r) => {
    const { d } = deps({ purge: vi.fn(async () => r) });
    render(<LoginForm next="/" deps={d} />);
    await fillAndSend();
    await waitFor(() => expect(d.navigate).toHaveBeenCalledWith("/"));
  });

  it("does NOT go on when nothing could be purged: stays, says so, and ends the new session (plan L.3)", async () => {
    const { d, order } = deps({ purge: vi.fn(async (): Promise<PurgeResult> => "not-purged") });
    render(<LoginForm next="/" deps={d} />);
    await fillAndSend();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(LOGIN_TEXT.notPurged));
    expect(d.navigate).not.toHaveBeenCalled();
    // the flag first: even if this page dies now, the next page load purges before the app shows anything
    expect(order).toEqual(["post", "flag set", "logout"]);
  });

  // review 2026-12-14: the session just made must not outlive a failed purge silently
  it("the sign-out fails once: tried again, and on success the usual message", async () => {
    const logout = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { d } = deps({ purge: vi.fn(async (): Promise<PurgeResult> => "not-purged"), logout });
    render(<LoginForm next="/" deps={d} />);
    await fillAndSend();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(LOGIN_TEXT.notPurged));
    expect(logout).toHaveBeenCalledTimes(2);
  });
  it("the sign-out fails twice: stays on the login screen, says so, and the purge flag stays set for the next page load", async () => {
    const logout = vi.fn(async () => false);
    const { d } = deps({ purge: vi.fn(async (): Promise<PurgeResult> => "not-purged"), logout });
    render(<LoginForm next="/" deps={d} />);
    await fillAndSend();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(LOGIN_TEXT.notPurgedSignedIn));
    expect(logout).toHaveBeenCalledTimes(2);
    expect(d.purgeFlag.set).toHaveBeenCalledTimes(1);
    expect(d.purgeFlag.clear).not.toHaveBeenCalled();
    expect(d.navigate).not.toHaveBeenCalled();
  });
  it("a next that normalises to another site is never navigated to", async () => {
    const { d } = deps();
    render(<LoginForm next="/.//evil.com" deps={d} />);
    await fillAndSend();
    await waitFor(() => expect(d.navigate).toHaveBeenCalledWith("/"));
  });

  it("shows that it is working and cannot be sent twice", async () => {
    let answer!: (r: Response) => void;
    const { d } = deps({ post: vi.fn(() => new Promise<Response>((r) => (answer = r))) });
    render(<LoginForm next="/" deps={d} />);
    await fillAndSend();
    expect(submit().textContent).toBe("กำลังเข้าสู่ระบบ…");
    expect((submit() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(submit());
    expect(d.post).toHaveBeenCalledTimes(1);
    await act(async () => answer(json(401, { error: "wrong_credentials" })));
  });
});

describe("LoginForm: what goes wrong", () => {
  it("wrong name or password: one message, the password emptied, the name kept, focus back on the password", async () => {
    const { d } = deps({ post: vi.fn(async () => json(401, { error: "wrong_credentials" })) });
    render(<LoginForm next="/" deps={d} />);
    await fillAndSend("Pim", "wrong one");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("ชื่อหรือรหัสผ่านไม่ถูกต้อง"));
    expect(passwordField().value).toBe("");
    expect(nameField().value).toBe("Pim");
    expect(document.activeElement).toBe(passwordField());
    expect(d.navigate).not.toHaveBeenCalled();
    expect(d.purge).not.toHaveBeenCalled();
  });

  it("too many tries: the wait in minutes, and the button stays off until then", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { d } = deps({ post: vi.fn(async () => json(429, { error: "throttled", retryAfterSec: 540 }, { "retry-after": "540" })) });
      render(<LoginForm next="/" deps={d} />);
      await fillAndSend();
      await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(throttledText(540)));
      expect(throttledText(540)).toBe("พิมพ์ผิดหลายครั้ง ลองใหม่ได้ในอีก 9 นาที");
      expect(throttledText(61)).toBe("พิมพ์ผิดหลายครั้ง ลองใหม่ได้ในอีก 2 นาที");
      expect(throttledText(5)).toBe("พิมพ์ผิดหลายครั้ง ลองใหม่ได้ในอีก 1 นาที");
      expect((submit() as HTMLButtonElement).disabled).toBe(true);
      await act(async () => {
        vi.advanceTimersByTime(541_000);
      });
      expect((submit() as HTMLButtonElement).disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    [json(503, { error: "busy" }, { "retry-after": "2" }), LOGIN_TEXT.busy],
    [json(503, { error: "database_unavailable" }), LOGIN_TEXT.database],
    [json(500, { error: "internal" }), LOGIN_TEXT.failed],
    [new Response("<html>", { status: 502 }), LOGIN_TEXT.failed],
  ])("answer %# says what happened", async (res, text) => {
    const { d } = deps({ post: vi.fn(async () => res) });
    render(<LoginForm next="/" deps={d} />);
    await fillAndSend();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(text));
    expect(d.navigate).not.toHaveBeenCalled();
  });

  it("the app cannot be reached (fetch fails): says so", async () => {
    const { d } = deps({ post: vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))) });
    render(<LoginForm next="/" deps={d} />);
    await fillAndSend();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(LOGIN_TEXT.unreachable));
  });

  it("offline: the button is off and the page says sign-in needs the internet", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    const { d } = deps();
    render(<LoginForm next="/" deps={d} />);
    expect(screen.getByText("เข้าสู่ระบบต้องต่ออินเทอร์เน็ต")).toBeTruthy();
    expect((submit() as HTMLButtonElement).disabled).toBe(true);
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect((submit() as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("LoginForm: answers another learner left on this device", () => {
  it("says whose and how many (they are sent when that learner signs in here)", () => {
    const { d } = deps({ others: [{ id: "local", name: "Pim", count: 3 }] });
    render(<LoginForm next="/" deps={d} />);
    expect(screen.getByText("มีคำตอบของ Pim 3 รายการรอส่งในเครื่องนี้ จะส่งเมื่อ Pim เข้าสู่ระบบในเครื่องนี้")).toBeTruthy();
  });
});

// review 2026-12-14: before hydration a native submit would be a GET with the password in the address.
describe("LoginForm before its script runs", () => {
  const html = () => renderToString(<LoginForm next="/day/3" deps={deps().d} />);
  it("the form is a POST whose action has no query, so no field can ever go into a URL", () => {
    const doc = new DOMParser().parseFromString(html(), "text/html");
    const form = doc.querySelector("form")!;
    expect(form.getAttribute("method")).toBe("post");
    expect(form.getAttribute("action") ?? "").not.toMatch(/\?/);
  });
  it("fields and the submit button are disabled until the page is live, with a Thai note for a browser without scripts", () => {
    const doc = new DOMParser().parseFromString(html(), "text/html");
    for (const el of doc.querySelectorAll("input, button[type=submit]")) expect(el.hasAttribute("disabled"), el.outerHTML).toBe(true);
    expect(html()).toContain("<noscript>");
    expect(html()).toContain(LOGIN_TEXT.noScript);
  });
  it("once live they are enabled", () => {
    render(<LoginForm next="/" deps={deps().d} />);
    expect(nameField().disabled).toBe(false);
    expect(passwordField().disabled).toBe(false);
    expect((submit() as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("LoginForm on a plain-http address of another device", () => {
  it("says to open the https address and cannot be sent", () => {
    render(<LoginForm next="/" deps={deps({ insecure: true }).d} />);
    expect(screen.getByText(LOGIN_TEXT.needsHttps)).toBeTruthy();
    expect((submit() as HTMLButtonElement).disabled).toBe(true);
    expect(nameField().disabled).toBe(true);
    expect(passwordField().disabled).toBe(true);
  });
});
