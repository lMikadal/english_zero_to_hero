// POST /api/auth/login and POST /api/auth/logout (docs/plans/login-plan.md D). Both go through the same body checks as every
// JSON route (readJsonBody: JSON only, so a form on another site cannot post here) but NOT through runJsonRoute: nobody is
// signed in on the login page, and an old page must always be able to sign out, so neither needs a session or a
// learner-claim (the proxy still lets only /api/auth/login through without a session).
// Answers:
//   login  200 { ok: true } + the session cookie (this browser's previous session, if any, is ended) | 401 wrong_credentials (unknown name = wrong password, the same answer)
//          | 429 throttled { retryAfterSec } + Retry-After | 503 busy + Retry-After: 2 | 503 database_unavailable | 500
//   logout 200 { ok: true } + the cookie cleared | 503 database_unavailable (cookie kept: still signed in, try again)
// Nothing typed, no token and no hash is ever logged or echoed.
import { getDb } from "@/db/client";
import { isUnreachable } from "@/db/queries/tx";
import type { Db } from "@/db/types";
import type { AccessEnv } from "@/lib/access/guard";
import { loginDeps } from "@/lib/auth/accounts";
import { clearedSessionCookie, cookieSecure, loginClientKey, readSessionToken, sessionCookie } from "@/lib/auth/cookie";
import { AuthBusyError, AuthStoreError } from "@/lib/auth/errors";
import { attemptLogin, type LoginResult } from "@/lib/auth/login";
import { deleteSession } from "@/lib/auth/session";
import { createLoginThrottle, type LoginThrottle } from "@/lib/auth/throttle";
import { json, readJsonBody } from "./route";

export type AuthRouteDeps = {
  attempt(input: { ip: string; name: string; password: string }): Promise<LoginResult>;
  endSession(token: string): Promise<void>;
  now(): Date;
  env: AccessEnv;
};

/** Longest name and password the route reads (the name rules allow 40 code points; the password cap is 1024 after NFKC). */
const MAX_NAME_CHARS = 200;
const MAX_PASSWORD_CHARS = 4096;

export type LoginBody = { name: string; password: string };

export function isLoginBody(b: unknown): b is LoginBody {
  if (typeof b !== "object" || b === null || Array.isArray(b)) return false;
  const keys = Object.keys(b);
  if (keys.length !== 2 || !keys.includes("name") || !keys.includes("password")) return false;
  const { name, password } = b as Record<string, unknown>;
  return typeof name === "string" && typeof password === "string" && name.length > 0 && name.length <= MAX_NAME_CHARS && password.length > 0 && password.length <= MAX_PASSWORD_CHARS;
}

const isObject = (b: unknown) => typeof b === "object" && b !== null && !Array.isArray(b);

/** The real dependencies: this database, ONE throttle for the process, sessions from `now`. */
export function authRouteDeps(db: Db, throttle: LoginThrottle, now: () => Date = () => new Date()): AuthRouteDeps {
  const core = loginDeps(db, throttle, now);
  return {
    attempt: (input) => attemptLogin(core, input),
    endSession: (token) => deleteSession(db, token),
    now,
    env: process.env,
  };
}

// one throttle per server process: the per-IP in-flight cap and the failure counts live in it (kept across hot reloads in dev)
const holder = globalThis as unknown as { __ezhLoginThrottle?: LoginThrottle };
function processThrottle(): LoginThrottle {
  holder.__ezhLoginThrottle ??= createLoginThrottle();
  return holder.__ezhLoginThrottle;
}
const defaultDeps = (): AuthRouteDeps => authRouteDeps(getDb(), processThrottle());

function failure(where: string, err: unknown): Response {
  // AuthStoreError carries a label and a Postgres code only; anything else is named by its class, never its message
  console.error(`[auth] ${where} failed:`, err instanceof AuthStoreError ? err.message : err instanceof Error ? err.name : typeof err);
  return isUnreachable(err) ? json({ error: "database_unavailable" }, 503) : json({ error: "internal" }, 500);
}

export async function handleLogin(req: Request, deps?: AuthRouteDeps): Promise<Response> {
  try {
    const read = await readJsonBody(req, isLoginBody);
    if (!read.ok) return read.response;
    const { name, password } = read.body as LoginBody;
    const d = deps ?? defaultDeps();
    const result = await d.attempt({ ip: loginClientKey(req.headers, d.env), name, password });
    if (result.kind === "throttled") {
      return json({ error: "throttled", retryAfterSec: result.retryAfterSec }, 429, { "Retry-After": String(result.retryAfterSec) });
    }
    if (result.kind === "wrong") {
      // for the owner (fix: make prod-user-password); no name, no value
      if (result.storedHashUnreadable) console.warn("[auth] sign-in refused: stored hash unreadable (set a new password with user-password)");
      return json({ error: "wrong_credentials" }, 401);
    }
    // this browser's previous session (a valid old cookie) is replaced, not left behind (review 2026-12-14). A failure here
    // does not undo the sign-in: the old row expires or is swept like any other
    const old = readSessionToken(req.headers.get("cookie"));
    if (old !== null && old !== result.token) {
      try {
        await d.endSession(old);
      } catch (err) {
        console.error("[auth] ending the previous session at sign-in failed:", err instanceof AuthStoreError ? err.message : err instanceof Error ? err.name : typeof err);
      }
    }
    const res = json({ ok: true }, 200);
    res.headers.append("set-cookie", sessionCookie(result.token, result.expiresAt, d.now(), cookieSecure(req.headers, d.env)));
    return res;
  } catch (err) {
    if (err instanceof AuthBusyError) return json({ error: "busy" }, 503, { "Retry-After": String(err.retryAfterSec) });
    return failure("sign-in", err);
  }
}

export async function handleLogout(req: Request, deps?: AuthRouteDeps): Promise<Response> {
  try {
    const read = await readJsonBody(req, isObject);
    if (!read.ok) return read.response;
    const d = deps ?? defaultDeps();
    const token = readSessionToken(req.headers.get("cookie"));
    if (token !== null) await d.endSession(token);
    const res = json({ ok: true }, 200);
    res.headers.append("set-cookie", clearedSessionCookie(cookieSecure(req.headers, d.env)));
    return res;
  } catch (err) {
    return failure("sign-out", err);
  }
}
