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
      return { match: hash === "stored-hash" && pw === PW, unreadable: false };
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
    expect(d.throttle.inFlight("ip")).toBe(0);
  });

  it("per-IP cap: one device has at most 2 attempts in flight; the 3rd is refused at once (no lookup, no queue slot), other devices go on", async () => {
    let open!: () => void;
    const held = new Promise<void>((r) => (open = r));
    const { d } = deps({
      verify: vi.fn(async () => {
        await held;
        return { match: false, unreadable: false };
      }),
    });
    const a1 = attemptLogin(d, { ip: "A", name: "made-up-1", password: "x" });
    const a2 = attemptLogin(d, { ip: "A", name: "made-up-2", password: "x" });
    await expect(attemptLogin(d, { ip: "A", name: "made-up-3", password: "x" })).rejects.toBeInstanceOf(AuthBusyError);
    expect(d.findLogin).toHaveBeenCalledTimes(2);
    expect(d.throttle.inFlight("A")).toBe(2);
    const b = attemptLogin(d, { ip: "B", name: "ploy", password: PW });
    open();
    expect(await Promise.all([a1, a2])).toEqual([{ kind: "wrong" }, { kind: "wrong" }]);
    expect((await b).kind).toBe("wrong"); // verify is the held fake here; what matters is that B was not refused
    expect(d.throttle.inFlight("A")).toBe(0);
    expect(d.throttle.inFlight("B")).toBe(0);
    // the refused 3rd was not counted as a failure: 2 failures for two different names
    expect(d.throttle.check("A", "made-up-3")).toEqual({ ok: true });
  });

  it("the in-flight count is released when a lookup or the session fails", async () => {
    const { d } = deps({ findLogin: vi.fn(async () => Promise.reject(new Error("db down"))) });
    await expect(attemptLogin(d, { ip: "A", name: "x", password: "y" })).rejects.toThrow("db down");
    expect(d.throttle.inFlight("A")).toBe(0);
  });

  it("a corrupt stored hash: 'wrong' like any wrong password, with a flag for the log line (no name, no hash)", async () => {
    const { d } = deps({ verify: vi.fn(async () => ({ match: false, unreadable: true })) });
    const r = await attemptLogin(d, { ip: "ip", name: "ploy", password: PW });
    expect(r).toEqual({ kind: "wrong", storedHashUnreadable: true });
    expect(JSON.stringify(r)).not.toContain("ploy");
    expect(JSON.stringify(r)).not.toContain("stored-hash");
  });

  it("a name with invisible or control characters: no lookup, still one dummy scrypt, 'wrong', counted", async () => {
    const { d, calls } = deps();
    expect(await attemptLogin(d, { ip: "ip", name: "ploㅤy", password: PW })).toEqual({ kind: "wrong" });
    expect(calls).toEqual(["verify:null"]);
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
