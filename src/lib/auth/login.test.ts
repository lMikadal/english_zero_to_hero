// @vitest-environment node
// The login core (docs/plans/login-plan.md D): the order of the checks, with fakes. Nothing calls it yet (route: PR 4).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthBusyError } from "./errors";
import { attemptLogin, type LoginDeps } from "./login";
import { createLoginThrottle } from "./throttle";

const PW = "a fine password";
const TOKEN = "T".repeat(43);

function deps(over: Partial<LoginDeps> = {}) {
  const calls: string[] = [];
  const d: LoginDeps = {
    throttle: createLoginThrottle({ now: () => 0 }),
    findLogin: vi.fn(async (key: string) => {
      calls.push(`find:${key}`);
      return key === "ploy" ? { userId: "u-ploy", hash: "stored-hash" } : null;
    }),
    verify: vi.fn(async (pw: string, hash: string | null) => {
      calls.push(`verify:${hash}`);
      return hash === "stored-hash" && pw === PW;
    }),
    startSession: vi.fn(async (userId: string) => {
      calls.push(`session:${userId}`);
      return { token: TOKEN, expiresAt: new Date(0) };
    }),
    ...over,
  };
  return { d, calls };
}

let logged: string[] = [];
beforeEach(() => {
  logged = [];
  for (const k of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(" ")));
});
afterEach(() => vi.restoreAllMocks());

describe("attemptLogin", () => {
  it("right name and password: one scrypt, then a session for that learner", async () => {
    const { d, calls } = deps();
    const r = await attemptLogin(d, { ip: "100.1.1.1", name: "  PLOY ", password: PW });
    expect(r).toEqual({ kind: "ok", userId: "u-ploy", token: TOKEN, expiresAt: new Date(0) });
    expect(calls).toEqual(["find:ploy", "verify:stored-hash", "session:u-ploy"]);
  });

  it("wrong password: 'wrong', no session, the failure is counted", async () => {
    const { d, calls } = deps();
    expect(await attemptLogin(d, { ip: "ip", name: "ploy", password: "nope" })).toEqual({ kind: "wrong" });
    expect(calls).not.toContain("session:u-ploy");
  });

  it("unknown name: the same scrypt runs against the dummy (verify(pw, null)), the same answer as a wrong password", async () => {
    const { d, calls } = deps();
    expect(await attemptLogin(d, { ip: "ip", name: "nobody", password: PW })).toEqual({ kind: "wrong" });
    expect(calls).toEqual(["find:nobody", "verify:null"]);
  });

  it("a learner with no password yet is treated like an unknown name (dummy scrypt, 'wrong')", async () => {
    const { d, calls } = deps({ findLogin: vi.fn(async () => ({ userId: "local", hash: null })) });
    expect(await attemptLogin(d, { ip: "ip", name: "owner", password: PW })).toEqual({ kind: "wrong" });
    expect(calls).toEqual(["verify:null"]);
  });

  it("the throttle runs BEFORE any lookup or hashing: the 6th try neither reads the database nor runs scrypt", async () => {
    const { d } = deps();
    for (let i = 0; i < 5; i++) expect((await attemptLogin(d, { ip: "ip", name: "ploy", password: "bad" })).kind).toBe("wrong");
    vi.mocked(d.verify).mockClear();
    vi.mocked(d.findLogin).mockClear();
    const r = await attemptLogin(d, { ip: "ip", name: "Ploy", password: PW });
    expect(r).toEqual({ kind: "throttled", retryAfterSec: 15 * 60 });
    expect(d.verify).not.toHaveBeenCalled();
    expect(d.findLogin).not.toHaveBeenCalled();
  });

  it("unknown names are counted too (guessing names is throttled like guessing passwords)", async () => {
    const { d } = deps();
    for (let i = 0; i < 5; i++) await attemptLogin(d, { ip: "ip", name: "nobody", password: "x" });
    expect((await attemptLogin(d, { ip: "ip", name: "nobody", password: "x" })).kind).toBe("throttled");
    expect((await attemptLogin(d, { ip: "ip", name: "ploy", password: PW })).kind).toBe("ok");
  });

  it("the pair is (IP, login key): spellings of the same name share one counter", async () => {
    const { d } = deps();
    for (const n of ["ploy", "PLOY", " Ploy", "ploy  ", "ＰＬＯＹ"]) await attemptLogin(d, { ip: "ip", name: n, password: "bad" });
    expect((await attemptLogin(d, { ip: "ip", name: "ploy", password: PW })).kind).toBe("throttled");
  });

  it("a busy scrypt queue is passed on (the route answers 503) and is not counted as a failure", async () => {
    const { d } = deps({ verify: vi.fn(async () => Promise.reject(new AuthBusyError())) });
    for (let i = 0; i < 6; i++) await expect(attemptLogin(d, { ip: "ip", name: "ploy", password: "x" })).rejects.toBeInstanceOf(AuthBusyError);
    expect(d.throttle.check("ip", "ploy")).toEqual({ ok: true });
  });

  it("logs nothing and never returns the password", async () => {
    const { d } = deps();
    const results = [
      await attemptLogin(d, { ip: "ip", name: "ploy", password: PW }),
      await attemptLogin(d, { ip: "ip", name: "ploy", password: "bad-secret" }),
      await attemptLogin(d, { ip: "ip", name: "nobody", password: "bad-secret" }),
    ];
    expect(logged).toEqual([]);
    expect(JSON.stringify(results)).not.toContain(PW);
    expect(JSON.stringify(results)).not.toContain("bad-secret");
  });
});
