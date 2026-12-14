// Login names and passwords in the database (docs/plans/login-plan.md B, C). Used by the account commands (PR 2) and the
// login route (PR 4); nothing calls them yet.
import * as q from "@/db/queries/auth";
import type { Db, DbOrTx } from "@/db/types";
import { NameTakenError } from "./errors";
import type { LoginDeps } from "./login";
import { displayName, loginKey } from "./name";
import { checkPassword, hashPassword } from "./password";
import { createSession, deleteExpiredSessions } from "./session";
import { guard, pgCode } from "./store-guard";
import type { LoginThrottle } from "./throttle";

/** The learner with this login key and their hash (null: no password yet), or null when nobody has it. */
export async function findLogin(db: DbOrTx, key: string): Promise<{ userId: string; hash: string | null } | null> {
  const row = await guard("find login", () => q.selectLoginByKey(db, key));
  return row ? { userId: row.userId, hash: row.hash ?? null } : null;
}

/**
 * Sets a learner's login name. Refuses (NameTakenError) a name whose key another learner already has: checked first, and
 * the unique index on login_key catches a race. Returns the name as stored.
 */
export async function setLoginName(db: DbOrTx, userId: string, raw: string): Promise<string> {
  const name = displayName(raw);
  const key = loginKey(raw);
  if (await guard("check login name", () => q.otherUserWithKey(db, key, userId))) throw new NameTakenError();
  let updated: number;
  try {
    updated = await q.updateLoginName(db, userId, name, key);
  } catch (e) {
    if (pgCode(e) === "23505") throw new NameTakenError();
    return guard("set login name", () => Promise.reject(e));
  }
  if (updated !== 1) throw new Error("no such learner");
  return name;
}

/**
 * Sets (or replaces) a learner's password and signs them out on every device, in one transaction. The hash is computed
 * before the transaction (scrypt does not hold a connection). Returns how many sessions were deleted.
 */
export async function setPassword(db: Db, userId: string, password: string, now: Date): Promise<number> {
  const hash = await hashPassword(password);
  return guard("set password", () =>
    db.transaction(async (tx) => {
      await q.upsertPassword(tx, userId, hash, now);
      return q.deleteSessionsOfUser(tx, userId);
    }),
  );
}

/**
 * The real dependencies of attemptLogin: this database, scrypt (dummy hash for unknown names), sessions from `now()`.
 * Make ONE throttle per process and pass it to every call: the per-IP in-flight cap lives in it.
 */
export function loginDeps(db: Db, throttle: LoginThrottle, now: () => Date = () => new Date()): LoginDeps {
  return {
    throttle,
    findLogin: (key) => findLogin(db, key),
    verify: checkPassword,
    startSession: async (userId) => {
      const t = now();
      const session = await createSession(db, userId, t);
      await deleteExpiredSessions(db, t);
      return session;
    },
  };
}
