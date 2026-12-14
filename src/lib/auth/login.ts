// The login core (docs/plans/login-plan.md D), in the order that matters:
//   1. the throttle, before anything else (a refused try costs no database read and no scrypt)
//   2. the per-IP in-flight cap: a device with 2 attempts going gets AuthBusyError at once (no lookup, no queue slot)
//   3. the learner by login key (a name with invisible/control characters cannot exist: no lookup)
//   4. exactly one scrypt: against their hash, or against the dummy hash (unknown name, no password, corrupt hash)
//   5. a session for the right password
// Unknown name, wrong password and corrupt hash give the same answer; a corrupt hash only adds a flag for the log line.
// Nothing calls this yet: the route comes in PR 4 (and creates the profile on a learner's first sign-in in PR 6). It
// logs nothing.
import { AuthBusyError, InvalidNameError } from "./errors";
import { loginKey } from "./name";
import type { PasswordCheck } from "./password";
import type { LoginThrottle } from "./throttle";

export type LoginDeps = {
  throttle: LoginThrottle;
  findLogin(key: string): Promise<{ userId: string; hash: string | null } | null>;
  verify(password: string, hash: string | null): Promise<PasswordCheck>;
  startSession(userId: string): Promise<{ token: string; expiresAt: Date }>;
};

export type LoginResult =
  | { kind: "ok"; userId: string; token: string; expiresAt: Date }
  // storedHashUnreadable: the route logs "stored hash unreadable" (no name) so the owner can reset that password
  | { kind: "wrong"; storedHashUnreadable?: true }
  | { kind: "throttled"; retryAfterSec: number };

/** The key of a typed name, or null for a name no learner can have (the try still costs one dummy scrypt). */
function keyOf(name: string): string | null {
  try {
    return loginKey(name);
  } catch (e) {
    if (e instanceof InvalidNameError) return null;
    throw e;
  }
}

/** AuthBusyError (this device's cap, or the scrypt queue) is passed on (the route answers 503) and is not a failure. */
export async function attemptLogin(deps: LoginDeps, input: { ip: string; name: string; password: string }): Promise<LoginResult> {
  const key = keyOf(input.name);
  // names that cannot exist share one counter per device
  const pair = key ?? "\u0000invalid";
  const gate = deps.throttle.check(input.ip, pair);
  if (!gate.ok) return { kind: "throttled", retryAfterSec: gate.retryAfterSec };
  if (!deps.throttle.enter(input.ip)) throw new AuthBusyError();
  try {
    const found = key === null ? null : await deps.findLogin(key);
    const check = await deps.verify(input.password, found?.hash ?? null);
    if (!check.match || !found) {
      deps.throttle.fail(input.ip, pair);
      return check.unreadable ? { kind: "wrong", storedHashUnreadable: true } : { kind: "wrong" };
    }
    deps.throttle.succeed(input.ip, pair);
    const session = await deps.startSession(found.userId);
    return { kind: "ok", userId: found.userId, ...session };
  } finally {
    deps.throttle.leave(input.ip);
  }
}
