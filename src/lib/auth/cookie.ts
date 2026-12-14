// The session cookie (docs/plans/login-plan.md D): ezh_session, HttpOnly, SameSite=Lax, Path=/, host-only (no Domain),
// Max-Age up to 365 days. Secure whenever the request did NOT come from this machine straight to the port: through
// `tailscale serve` (https, the phone) it is Secure; dev (http://localhost:3000), e2e (http://127.0.0.1:3196) and a browser
// on the host (http://127.0.0.1:3100) are plain http and would never get a Secure cookie back. No new env setting.
// Side effect (docs/DEPLOYMENT.md): plain http through Tailscale (no serve) cannot sign in.
import type { AccessEnv } from "@/lib/access/guard";
import { clientOf } from "@/lib/access/guard";
import { isWellFormedToken, SESSION_COOKIE } from "./session";

type HeaderGet = { get(name: string): string | null };

const FLAGS = "Path=/";
const TAIL = "HttpOnly; SameSite=Lax";

/** Set-Cookie for a session that lasts until `expiresAt`. Throws for anything that is not a session token. */
export function sessionCookie(token: string, expiresAt: Date, now: Date, secure: boolean): string {
  if (!isWellFormedToken(token)) throw new Error("not a session token");
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
  return `${SESSION_COOKIE}=${token}; ${FLAGS}; Max-Age=${maxAge}; ${TAIL}${secure ? "; Secure" : ""}`;
}

/** Set-Cookie that removes the session cookie (same name, path and flags, so the browser matches it). */
export function clearedSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; ${FLAGS}; Max-Age=0; ${TAIL}${secure ? "; Secure" : ""}`;
}

/** Secure unless the request came from this machine straight to the port (then it is plain http). Unknown = Secure. */
export function cookieSecure(headers: HeaderGet, env: AccessEnv): boolean {
  return clientOf(headers, env).kind !== "local";
}

/** The "IP" the login throttle counts per (docs/plans/login-plan.md D): the device's address, "local" or "unknown". */
export function loginClientKey(headers: HeaderGet, env: AccessEnv): string {
  const c = clientOf(headers, env);
  return c.kind === "ip" ? c.ip : c.kind;
}

/** The session token in a Cookie header, or null when there is none of the right shape. */
export function readSessionToken(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== SESSION_COOKIE) continue;
    const value = part.slice(eq + 1).trim();
    return isWellFormedToken(value) ? value : null;
  }
  return null;
}
