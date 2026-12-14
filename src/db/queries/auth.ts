// Queries of the auth store (docs/plans/login-plan.md B, D). Called only from src/lib/auth/*, which hashes tokens before
// they get here (a session is found by sha256(token), never by the token) and wraps every error (AuthStoreError).
import { and, desc, eq, gt, inArray, isNotNull, lt, lte, ne, sql } from "drizzle-orm";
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

/** Makes this learner the owner (the unique index user_one_owner refuses a second one). */
export async function markOwner(db: DbOrTx, userId: string): Promise<number> {
  const rows = await db.update(user).set({ isOwner: true, updatedAt: sql`now()` }).where(eq(user.id, userId)).returning({ id: user.id });
  return rows.length;
}

/** The login name and owner flag of one learner. */
export async function selectAccount(db: DbOrTx, userId: string) {
  const [row] = await db.select({ loginName: user.loginName, isOwner: user.isOwner }).from(user).where(eq(user.id, userId));
  return row;
}

/**
 * Every learner for `user-list`: name, owner flag, whether a password is set (never the hash), sessions alive at `now`, the
 * newest last_seen_at of their sessions. The owner first, then by creation.
 */
export async function selectAccounts(db: DbOrTx, now: Date) {
  const rows = await db
    .select({
      id: user.id,
      loginName: user.loginName,
      isOwner: user.isOwner,
      createdAt: user.createdAt,
      hasPassword: sql<boolean>`${userPassword.userId} IS NOT NULL`,
      liveSessions: sql<number>`(SELECT count(*)::int FROM ${sessions} WHERE ${sessions.userId} = ${user.id} AND ${sessions.expiresAt} > ${now.toISOString()}::timestamptz)`,
      lastSeen: sql<string | null>`(SELECT max(${sessions.lastSeenAt}) FROM ${sessions} WHERE ${sessions.userId} = ${user.id})`,
    })
    .from(user)
    .leftJoin(userPassword, eq(userPassword.userId, user.id))
    .orderBy(desc(user.isOwner), user.createdAt, user.id);
  return rows.map((r) => ({ ...r, liveSessions: Number(r.liveSessions), lastSeen: r.lastSeen === null ? null : new Date(r.lastSeen) }));
}

/** The owner, if it is someone other than `userId`. */
export async function selectOtherOwner(db: DbOrTx, userId: string): Promise<string | undefined> {
  const [row] = await db.select({ id: user.id }).from(user).where(and(eq(user.isOwner, true), ne(user.id, userId)));
  return row?.id;
}

/** True when at least one learner can sign in: a login name AND a password (the first-run screen shows until then). */
export async function selectAnyLogin(db: DbOrTx): Promise<boolean> {
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .innerJoin(userPassword, eq(userPassword.userId, user.id))
    .where(isNotNull(user.loginKey))
    .limit(1);
  return rows.length === 1;
}

// ---- user-add / user-remove (docs/plans/login-plan.md C, PR 6) ---------------------------------------------------------

/** The owner's id, if there is an owner. */
export async function selectOwnerId(db: DbOrTx): Promise<string | undefined> {
  const [row] = await db.select({ id: user.id }).from(user).where(eq(user.isOwner, true));
  return row?.id;
}

/** Whether a learner with this id exists (a new id must not). */
export async function userExists(db: DbOrTx, id: string): Promise<boolean> {
  const rows = await db.select({ id: user.id }).from(user).where(eq(user.id, id));
  return rows.length === 1;
}

/** A new learner who can sign in once a password is set: no email, not the owner. */
export async function insertLearner(db: DbOrTx, row: { id: string; name: string; key: string }): Promise<void> {
  await db.insert(user).values({ id: row.id, name: row.name, email: null, loginName: row.name, loginKey: row.key, isOwner: false });
}

/** The learner's name and owner flag, locking the row until the transaction ends (user-remove). */
export async function lockUser(db: DbOrTx, id: string) {
  const [row] = await db.select({ loginName: user.loginName, isOwner: user.isOwner }).from(user).where(eq(user.id, id)).for("update");
  return row;
}

export async function countUsers(db: DbOrTx): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(user);
  return Number(row?.n ?? 0);
}

/**
 * Every column that points at a learner, from the database's own catalog (not schema.ts): the single-column foreign keys
 * to "user" with their ON DELETE rule (pg_constraint.confdeltype: c cascade, n set null, d set default, r restrict,
 * a no action), and every public column named user_id WITHOUT such a key (on_delete null: its rows would outlive the learner).
 */
export async function selectLearnerColumns(db: DbOrTx): Promise<{ table: string; column: string; onDelete: string | null }[]> {
  const rows = await db.execute<{ table: string; column: string; on_delete: string | null }>(sql`
    SELECT c.relname AS table, a.attname AS column, f.confdeltype::text AS on_delete
    FROM pg_constraint f
    JOIN pg_class c ON c.oid = f.conrelid
    JOIN pg_attribute a ON a.attrelid = f.conrelid AND a.attnum = f.conkey[1]
    WHERE f.contype = 'f' AND f.confrelid = 'public."user"'::regclass AND cardinality(f.conkey) = 1
    UNION ALL
    SELECT c.relname, a.attname, NULL
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND a.attname = 'user_id' AND NOT a.attisdropped
      AND NOT EXISTS (
        SELECT 1 FROM pg_constraint f
        WHERE f.contype = 'f' AND f.conrelid = c.oid AND f.confrelid = 'public."user"'::regclass AND a.attnum = ANY (f.conkey))
    ORDER BY 1, 2`);
  return [...rows].map((r) => ({ table: r.table, column: r.column, onDelete: r.on_delete }));
}

/** How many rows of `table` have `column` = userId (names come from the catalog above, quoted as identifiers). */
export async function countRowsOf(db: DbOrTx, table: string, column: string, userId: string): Promise<number> {
  const rows = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM ${sql.identifier("public")}.${sql.identifier(table)} WHERE ${sql.identifier(column)} = ${userId}`);
  return Number([...rows][0]?.n ?? 0);
}

/** Deletes the learner; the foreign keys take every row of theirs with them (or set it to null where the schema says so). */
export async function deleteUser(db: DbOrTx, id: string): Promise<number> {
  const rows = await db.delete(user).where(eq(user.id, id)).returning({ id: user.id });
  return rows.length;
}
