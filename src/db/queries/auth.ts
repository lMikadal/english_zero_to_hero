// Queries of the auth store (docs/plans/login-plan.md B, D). Called only from src/lib/auth/*, which hashes tokens before
// they get here (a session is found by sha256(token), never by the token) and wraps every error (AuthStoreError).
import { and, eq, inArray, lt, lte, ne, gt, sql } from "drizzle-orm";
import { sessions, user, userPassword } from "../schema";
import type { DbOrTx } from "../types";

export type SessionRow = typeof sessions.$inferInsert;

/** Inserts the session only if the learner has a password, in ONE statement (no window between check and insert). True when written. */
export async function insertSessionIfPassword(db: DbOrTx, row: Required<SessionRow>): Promise<boolean> {
  const rows = await db.execute(sql`
    INSERT INTO ${sessions} (id, user_id, created_at, last_seen_at, expires_at)
    SELECT ${row.id}, ${userPassword.userId}, ${row.createdAt.toISOString()}::timestamptz, ${row.lastSeenAt.toISOString()}::timestamptz, ${row.expiresAt.toISOString()}::timestamptz
    FROM ${userPassword} WHERE ${userPassword.userId} = ${row.userId}
    RETURNING id`);
  return rows.length === 1;
}

/** The session with this id if it has not expired at `now`. */
export async function selectLiveSession(db: DbOrTx, id: string, now: Date) {
  const [row] = await db
    .select({ userId: sessions.userId, lastSeenAt: sessions.lastSeenAt, expiresAt: sessions.expiresAt })
    .from(sessions)
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, now)));
  return row;
}

/** Moves last_seen_at and expires_at, only if the last renewal is older than `renewedBefore`. True when it wrote. */
export async function renewSessionRow(db: DbOrTx, id: string, now: Date, expiresAt: Date, renewedBefore: Date): Promise<boolean> {
  const rows = await db
    .update(sessions)
    .set({ lastSeenAt: now, expiresAt })
    .where(and(eq(sessions.id, id), lt(sessions.lastSeenAt, renewedBefore)))
    .returning({ id: sessions.id });
  return rows.length === 1;
}

export async function deleteSessionById(db: DbOrTx, id: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, id));
}

export async function deleteSessionsOfUser(db: DbOrTx, userId: string): Promise<number> {
  const rows = await db.delete(sessions).where(eq(sessions.userId, userId)).returning({ id: sessions.id });
  return rows.length;
}

/** Deletes at most `limit` sessions that expired at or before `now`. */
export async function deleteExpiredSessionRows(db: DbOrTx, now: Date, limit: number): Promise<number> {
  const expired = db.select({ id: sessions.id }).from(sessions).where(lte(sessions.expiresAt, now)).limit(limit);
  const rows = await db.delete(sessions).where(inArray(sessions.id, expired)).returning({ id: sessions.id });
  return rows.length;
}

/** The learner whose login key is `key`, with their password hash (null when no password is set yet). */
export async function selectLoginByKey(db: DbOrTx, key: string) {
  const [row] = await db
    .select({ userId: user.id, hash: userPassword.hash })
    .from(user)
    .leftJoin(userPassword, eq(userPassword.userId, user.id))
    .where(eq(user.loginKey, key));
  return row;
}

/** Another learner (not `userId`) who already has this login key. */
export async function otherUserWithKey(db: DbOrTx, key: string, userId: string): Promise<string | undefined> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.loginKey, key), ne(user.id, userId)));
  return row?.id;
}

export async function updateLoginName(db: DbOrTx, userId: string, name: string, key: string): Promise<number> {
  const rows = await db.update(user).set({ loginName: name, loginKey: key, updatedAt: sql`now()` }).where(eq(user.id, userId)).returning({ id: user.id });
  return rows.length;
}

export async function upsertPassword(db: DbOrTx, userId: string, hash: string, changedAt: Date): Promise<void> {
  await db.insert(userPassword).values({ userId, hash, changedAt }).onConflictDoUpdate({ target: userPassword.userId, set: { hash, changedAt } });
}
