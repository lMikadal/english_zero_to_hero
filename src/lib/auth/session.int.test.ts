// @vitest-environment node
// The session store (docs/plans/login-plan.md B, D): only sha256(token) is stored, 365 days from the last use, renewed at
// most once a day, deleted one at a time or all of a learner's at once. Nothing calls it yet (proxy/route: PR 4).
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { user } from "@/db/schema";
import { cleanDatabase, connectTestDb, pgErrorCode, testDatabaseUrl } from "@/db/test-utils";
import { AuthStoreError, NoPasswordError } from "./errors";
import { createSession, deleteExpiredSessions, deleteSession, deleteUserSessions, readSession, sessionIdOf } from "./session";

const { sql, db } = connectTestDb();
// the test client shares drizzle's parsers, which return timestamps as strings
const iso = (v: unknown) => new Date(v as string).toISOString();
const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date("2026-12-14T10:00:00Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

beforeEach(async () => {
  await cleanDatabase(sql);
  await db.insert(user).values([
    { id: "a", name: "A", email: "a@example.com" },
    { id: "b", name: "B", email: "b@example.com" },
    { id: "nopw", name: "N", email: "n@example.com" },
  ]);
  // a session is only ever made for a learner with a password (createSession checks it in the same statement)
  await sql`INSERT INTO user_password (user_id, hash, changed_at) VALUES ('a', 'scrypt$test', now()), ('b', 'scrypt$test', now())`;
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

const rows = () => sql`SELECT id, user_id, created_at, last_seen_at, expires_at FROM sessions ORDER BY created_at, id`;

describe("createSession", () => {
  it("stores sha256(token) as the id and never the token itself; expires 365 days later", async () => {
    const { token, expiresAt } = await createSession(db, "a", T0);
    const [r] = await rows();
    expect(r.id).toBe(sessionIdOf(token));
    expect(r.user_id).toBe("a");
    expect(iso(r.created_at)).toBe(T0.toISOString());
    expect(iso(r.last_seen_at)).toBe(T0.toISOString());
    expect(expiresAt.toISOString()).toBe(at(365 * DAY).toISOString());
    expect(iso(r.expires_at)).toBe(expiresAt.toISOString());
    const dump = await sql`SELECT row_to_json(s)::text AS j FROM sessions s`;
    expect(dump[0].j).not.toContain(token);
  });

  it("the table itself refuses an id that is not a sha256 hex (a raw token can never be stored by mistake)", async () => {
    const { token } = await createSession(db, "a", T0);
    expect(await pgErrorCode(sql`INSERT INTO sessions (id, user_id, created_at, last_seen_at, expires_at) VALUES (${token}, 'a', now(), now(), now() + interval '1 day')`)).toBe("23514");
  });

  it("refuses a learner without a password (or an unknown id): typed error, no row", async () => {
    await expect(createSession(db, "nopw", T0)).rejects.toBeInstanceOf(NoPasswordError);
    await expect(createSession(db, "no-such-user", T0)).rejects.toBeInstanceOf(NoPasswordError);
    expect(await rows()).toHaveLength(0);
  });

  it("a database failure is reported without the token, its hash or the query parameters", async () => {
    // a client whose connection is closed: every query fails, and Drizzle's own error would list the parameters
    const dead = postgres(testDatabaseUrl(), { max: 1 });
    await dead.end();
    const err = await createSession(drizzle(dead, { schema }), "a", T0).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(AuthStoreError);
    const text = `${String(err)} ${JSON.stringify(err)} ${Object.values(err as object).join(" ")}`;
    expect(text).not.toMatch(/[A-Za-z0-9_-]{43}/);
    expect(text).not.toMatch(/[0-9a-f]{64}/);
    expect(text).not.toContain(T0.toISOString());
    expect((err as Error).cause).toBeUndefined();
  });
});

describe("readSession", () => {
  it("finds the learner of a live token", async () => {
    const { token } = await createSession(db, "a", T0);
    expect(await readSession(db, token, at(1000))).toEqual({ userId: "a", expiresAt: at(365 * DAY), renewed: false });
  });

  it("an unknown, malformed or empty token is nobody", async () => {
    await createSession(db, "a", T0);
    for (const t of ["x".repeat(43), "short", "", sessionIdOf("x")]) expect(await readSession(db, t, T0), t).toBeNull();
  });

  it("expires 365 days after the last use: valid 1 ms before, gone at the moment of expiry", async () => {
    const { token } = await createSession(db, "a", T0);
    // read at T0 + 12h (no renewal), so expiry stays T0 + 365d
    expect((await readSession(db, token, at(DAY / 2)))?.renewed).toBe(false);
    expect(await readSession(db, token, at(365 * DAY - 1))).not.toBeNull();
    const { token: t2 } = await createSession(db, "b", T0);
    expect(await readSession(db, t2, at(365 * DAY))).toBeNull();
  });

  it("sliding renewal: no write within a day of the last renewal; after that one UPDATE moves last_seen_at and expiry", async () => {
    const { token } = await createSession(db, "a", T0);
    expect(await readSession(db, token, at(DAY))).toMatchObject({ renewed: false, expiresAt: at(365 * DAY) });
    const [before] = await rows();
    expect(iso(before.last_seen_at)).toBe(T0.toISOString());

    const later = at(DAY + 1);
    expect(await readSession(db, token, later)).toEqual({ userId: "a", renewed: true, expiresAt: new Date(later.getTime() + 365 * DAY) });
    const [after] = await rows();
    expect(iso(after.last_seen_at)).toBe(later.toISOString());
    expect(iso(after.expires_at)).toBe(new Date(later.getTime() + 365 * DAY).toISOString());
    expect(iso(after.created_at)).toBe(T0.toISOString());
    // once renewed, not again the same day
    expect((await readSession(db, token, at(DAY + 2)))?.renewed).toBe(false);
  });

  it("a learner who uses the app every day never has to sign in again (well past 365 days)", async () => {
    const { token } = await createSession(db, "a", T0);
    for (let d = 2; d <= 800; d += 2) expect(await readSession(db, token, at(d * DAY)), `day ${d}`).not.toBeNull();
  });
});

describe("deleting sessions", () => {
  it("deleteSession signs out that device only", async () => {
    const one = await createSession(db, "a", T0);
    const two = await createSession(db, "a", T0);
    await deleteSession(db, one.token);
    expect(await readSession(db, one.token, T0)).toBeNull();
    expect(await readSession(db, two.token, T0)).not.toBeNull();
  });

  it("deleteUserSessions signs a learner out everywhere, and nobody else", async () => {
    const mine = await Promise.all([1, 2, 3].map(() => createSession(db, "a", T0)));
    const theirs = await createSession(db, "b", T0);
    expect(await deleteUserSessions(db, "a")).toBe(3);
    for (const s of mine) expect(await readSession(db, s.token, T0)).toBeNull();
    expect(await readSession(db, theirs.token, T0)).not.toBeNull();
  });

  it("deleteExpiredSessions removes at most `limit` expired rows and never a live one", async () => {
    for (let i = 0; i < 5; i++) await createSession(db, "a", at(-400 * DAY));
    const live = await createSession(db, "b", T0);
    expect(await deleteExpiredSessions(db, T0, 3)).toBe(3);
    expect(await deleteExpiredSessions(db, T0, 100)).toBe(2);
    expect(await readSession(db, live.token, T0)).not.toBeNull();
    expect(await rows()).toHaveLength(1);
  });

  it("deleting the learner deletes their sessions (ON DELETE CASCADE)", async () => {
    const s = await createSession(db, "a", T0);
    await sql`DELETE FROM "user" WHERE id = 'a'`;
    expect(await readSession(db, s.token, T0)).toBeNull();
    expect(await rows()).toHaveLength(0);
  });
});
