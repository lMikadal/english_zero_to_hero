// The login core (docs/plans/login-plan.md D), in the order that matters:
//   1. the throttle, before anything else (a refused try costs no database read and no scrypt)
//   2. the learner by login key
//   3. exactly one scrypt: against their hash, or against the dummy hash when the name is unknown or has no password
//   4. a session for the right password
// Unknown name and wrong password give the same answer. Nothing calls this yet: the route comes in PR 4 (and creates the
// profile on a learner's first sign-in in PR 6). It logs nothing.
import { loginKey } from "./name";
import type { LoginThrottle } from "./throttle";

export type LoginDeps = {
  throttle: LoginThrottle;
  findLogin(key: string): Promise<{ userId: string; hash: string | null } | null>;
  verify(password: string, hash: string | null): Promise<boolean>;
  startSession(userId: string): Promise<{ token: string; expiresAt: Date }>;
};

export type LoginResult = { kind: "ok"; userId: string; token: string; expiresAt: Date } | { kind: "wrong" } | { kind: "throttled"; retryAfterSec: number };

/** AuthBusyError from the scrypt queue is passed on (the route answers 503) and does not count as a failure. */
export async function attemptLogin(deps: LoginDeps, input: { ip: string; name: string; password: string }): Promise<LoginResult> {
  const key = loginKey(input.name);
  const gate = deps.throttle.check(input.ip, key);
  if (!gate.ok) return { kind: "throttled", retryAfterSec: gate.retryAfterSec };

  const found = await deps.findLogin(key);
  const ok = await deps.verify(input.password, found?.hash ?? null);
  if (!ok || !found) {
    deps.throttle.fail(input.ip, key);
    return { kind: "wrong" };
  }
  deps.throttle.succeed(input.ip, key);
  const session = await deps.startSession(found.userId);
  return { kind: "ok", userId: found.userId, ...session };
}
