// @vitest-environment node
// Who the request is for (docs/plans/login-plan.md E): the session cookie checked against the database, nothing else. No
// cookie or no live session = NotSignedInError; no learner is ever created on the way (the old ensureLocalUser did).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotSignedInError } from "@/lib/auth/errors";

const TOKEN = "q".repeat(43);
const state = vi.hoisted(() => ({ cookie: undefined as string | undefined, gate: null as string | null }));
const readSession = vi.hoisted(() => vi.fn());
const getAccount = vi.hoisted(() => vi.fn());
const ensure = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (n === "ezh_session" && state.cookie !== undefined ? { name: n, value: state.cookie } : undefined) }),
  headers: async () => new Headers(state.gate ? { "x-ezh-gate": state.gate } : {}),
}));
vi.mock("@/db/client", () => ({ getDb: () => ({ fake: true }) }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), readSession }));
vi.mock("@/lib/auth/accounts", () => ({ getAccount }));
vi.mock("./local-user", () => ({ ensureProfile: ensure, ensureLocalUser: vi.fn(), LOCAL_USER_ID: "local" }));

const mod = await import("./current-user");

beforeEach(() => {
  state.cookie = undefined;
  state.gate = null;
  readSession.mockReset();
  getAccount.mockReset();
  ensure.mockReset();
});

describe("getCurrentUserId", () => {
  it("no cookie: NotSignedInError without a database read", async () => {
    await expect(mod.getCurrentUserId()).rejects.toBeInstanceOf(NotSignedInError);
    expect(readSession).not.toHaveBeenCalled();
  });
  it("a cookie that is not a token: NotSignedInError without a database read", async () => {
    state.cookie = "abc";
    await expect(mod.getCurrentUserId()).rejects.toBeInstanceOf(NotSignedInError);
    expect(readSession).not.toHaveBeenCalled();
  });
  it("an unknown, expired or deleted session: NotSignedInError", async () => {
    state.cookie = TOKEN;
    readSession.mockResolvedValue(null);
    await expect(mod.getCurrentUserId()).rejects.toBeInstanceOf(NotSignedInError);
    expect(readSession).toHaveBeenCalledWith({ fake: true }, TOKEN, expect.any(Date));
  });
  it("a live session: its learner's id", async () => {
    state.cookie = TOKEN;
    readSession.mockResolvedValue({ userId: "local", expiresAt: new Date(), renewed: false });
    await expect(mod.getCurrentUserId()).resolves.toBe("local");
  });
  // the access.int.test.ts finding (review 2026-12-14): the profile row is made on the learner's first signed-in request
  it("a live session makes sure the learner has a profile row; a signed-out request never writes", async () => {
    await expect(mod.getCurrentUserId()).rejects.toBeInstanceOf(NotSignedInError);
    expect(ensure).not.toHaveBeenCalled();
    state.cookie = TOKEN;
    readSession.mockResolvedValue({ userId: "ploy", expiresAt: new Date(), renewed: false });
    await expect(mod.getCurrentUserId()).resolves.toBe("ploy");
    expect(ensure).toHaveBeenCalledWith({ fake: true }, "ploy", expect.any(Date));
  });
  it("a database failure is passed on as itself (the page shows 'cannot reach the database', the API 503), never as signed out", async () => {
    state.cookie = TOKEN;
    const down = new Error("down");
    readSession.mockRejectedValue(down);
    await expect(mod.getCurrentUserId()).rejects.toBe(down);
  });
});

describe("getSignedInLearner", () => {
  it("null without a session; id, name and owner flag with one", async () => {
    await expect(mod.getSignedInLearner()).resolves.toBeNull();
    state.cookie = TOKEN;
    readSession.mockResolvedValue({ userId: "local", expiresAt: new Date(), renewed: false });
    getAccount.mockResolvedValue({ loginName: "Pim", isOwner: true });
    await expect(mod.getSignedInLearner()).resolves.toEqual({ id: "local", name: "Pim", isOwner: true });
  });
});

describe("layoutLearner (the root layout's learner for the offline queue)", () => {
  it("on a public page (the proxy marked it: /login, /~offline) it is null and the database is never asked", async () => {
    state.gate = "public";
    state.cookie = TOKEN;
    await expect(mod.layoutLearner()).resolves.toBeNull();
    expect(readSession).not.toHaveBeenCalled();
  });
  it("on a signed-in page it is the session's learner, id and name", async () => {
    state.gate = "signed-in";
    state.cookie = TOKEN;
    readSession.mockResolvedValue({ userId: "local", expiresAt: new Date(), renewed: false });
    getAccount.mockResolvedValue({ loginName: "Pim", isOwner: true });
    await expect(mod.layoutLearner()).resolves.toEqual({ id: "local", name: "Pim" });
  });
  it("is null (nothing is sent, nothing is lost) when the database fails, and says so in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.gate = "signed-in";
    state.cookie = TOKEN;
    readSession.mockRejectedValue(new Error("down"));
    await expect(mod.layoutLearner()).resolves.toBeNull();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
  it("is null with no session", async () => {
    state.gate = "signed-in";
    await expect(mod.layoutLearner()).resolves.toBeNull();
  });
});

describe("no learner is created on the way any more", () => {
  it("current-user.ts calls ensureLocalUser only in its own definition, and nothing in the app's runtime calls it", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const root = path.join(process.cwd(), "src");
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    const callers = walk(root)
      .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f))
      .filter((f) => /\bensureLocalUser\s*\(/.test(fs.readFileSync(f, "utf8").replace(/export async function ensureLocalUser\s*\(/, "")))
      .map((f) => path.relative(process.cwd(), f))
      .sort();
    // user-owner (the owner's terminal command) and the test fixtures only
    expect(callers).toEqual(["src/lib/auth/user-commands.ts", "src/lib/server/test-helpers.ts"]);
  });
});
