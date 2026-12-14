// @vitest-environment node
// Login names, passwords and the login core against a real Postgres (docs/plans/login-plan.md B, C, D). Nothing calls
// these yet: the account commands come in PR 2, the login route in PR 4.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { user } from "@/db/schema";
import { cleanDatabase, connectTestDb, pgErrorCode } from "@/db/test-utils";
import { findLogin, loginDeps, setLoginName, setPassword } from "./accounts";
import { AuthStoreError, InvalidNameError, NameTakenError, PasswordTooLongError } from "./errors";
import { attemptLogin } from "./login";
import { loginKey } from "./name";
import { verifyPassword } from "./password";
import { createSession, readSession } from "./session";
import { createLoginThrottle } from "./throttle";

const { sql, db } = connectTestDb();
// the test client shares drizzle's parsers, which return timestamps as strings
const iso = (v: unknown) => new Date(v as string).toISOString();
const T0 = new Date("2026-12-14T10:00:00Z");
const PW = "a long test password";

beforeEach(async () => {
  await cleanDatabase(sql);
  await db.insert(user).values([
    { id: "local", name: "Learner", email: "local@local.invalid" },
    { id: "b", name: "B", email: "b@example.com" },
  ]);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("setLoginName", () => {
  it("stores the display name and its key; any spelling of the name finds the learner", async () => {
    expect(await setLoginName(db, "local", "  Ploy   Chan ")).toBe("Ploy Chan");
    const [r] = await sql`SELECT login_name, login_key FROM "user" WHERE id = 'local'`;
    expect(r).toEqual({ login_name: "Ploy Chan", login_key: "ploy chan" });
    expect(await findLogin(db, loginKey("PLOY chan"))).toEqual({ userId: "local", hash: null });
  });

  it("refuses a name whose key is already taken by another learner (both sara am spellings, case, spaces)", async () => {
    await setLoginName(db, "local", "นำฝน");
    await expect(setLoginName(db, "b", "นําฝน")).rejects.toBeInstanceOf(NameTakenError);
    await setLoginName(db, "local", "Ploy");
    await expect(setLoginName(db, "b", " PLOY ")).rejects.toThrow("มีชื่อนี้แล้ว (ไม่สนตัวพิมพ์ใหญ่เล็กและช่องว่าง)");
    const [r] = await sql`SELECT login_key FROM "user" WHERE id = 'b'`;
    expect(r.login_key).toBeNull();
  });

  it("renaming yourself to another spelling of your own name is fine", async () => {
    await setLoginName(db, "local", "ploy");
    expect(await setLoginName(db, "local", "Ploy")).toBe("Ploy");
  });

  it("the unique index catches a collision that skipped the check (a race)", async () => {
    await setLoginName(db, "local", "Ploy");
    expect(await pgErrorCode(sql`UPDATE "user" SET login_name = 'PLOY', login_key = 'ploy' WHERE id = 'b'`)).toBe("23505");
  });

  it("an invalid name is refused before anything is written", async () => {
    await expect(setLoginName(db, "local", "   ")).rejects.toBeInstanceOf(InvalidNameError);
    const [r] = await sql`SELECT login_name FROM "user" WHERE id = 'local'`;
    expect(r.login_name).toBeNull();
  });

  it("a name and its key are set together or not at all (CHECK)", async () => {
    expect(await pgErrorCode(sql`UPDATE "user" SET login_name = 'x' WHERE id = 'b'`)).toBe("23514");
  });
});

describe("only one owner", () => {
  it("a second is_owner = true is refused by the database", async () => {
    await sql`UPDATE "user" SET is_owner = true WHERE id = 'local'`;
    expect(await pgErrorCode(sql`UPDATE "user" SET is_owner = true WHERE id = 'b'`)).toBe("23505");
  });
});

describe("setPassword", () => {
  it("stores a scrypt hash (never the password) and signs the learner out everywhere, nobody else", async () => {
    await setPassword(db, "local", "the first long password", T0);
    await setPassword(db, "b", "b's long password", T0);
    const mine = [await createSession(db, "local", T0), await createSession(db, "local", T0)];
    const theirs = await createSession(db, "b", T0);
    expect(await setPassword(db, "local", PW, T0)).toBe(2);
    const [r] = await sql`SELECT hash, changed_at FROM user_password WHERE user_id = 'local'`;
    expect(r.hash).toMatch(/^scrypt\$15\$8\$1\$/);
    expect(r.hash).not.toContain(PW);
    expect(iso(r.changed_at)).toBe(T0.toISOString());
    expect(await verifyPassword(PW, r.hash as string)).toBe(true);
    for (const s of mine) expect(await readSession(db, s.token, T0)).toBeNull();
    expect(await readSession(db, theirs.token, T0)).not.toBeNull();
  });

  it("setting it again replaces the hash (one row per learner)", async () => {
    await setPassword(db, "local", PW, T0);
    await setPassword(db, "local", "another long password", T0);
    const r = await sql`SELECT hash FROM user_password WHERE user_id = 'local'`;
    expect(r).toHaveLength(1);
    expect(await verifyPassword("another long password", r[0].hash as string)).toBe(true);
  });

  it("a password over the length cap is a typed error and nothing is written", async () => {
    await expect(setPassword(db, "local", "y".repeat(1025), T0)).rejects.toBeInstanceOf(PasswordTooLongError);
    expect(await sql`SELECT 1 FROM user_password`).toHaveLength(0);
  });

  it("a corrupt stored hash for a real name: login is 'wrong' with the flag, never a throw", async () => {
    await setLoginName(db, "local", "Ploy");
    await setPassword(db, "local", PW, T0);
    await sql`UPDATE user_password SET hash = 'scrypt$garbage' WHERE user_id = 'local'`;
    const deps = loginDeps(db, createLoginThrottle({ now: () => T0.getTime() }), () => T0);
    expect(await attemptLogin(deps, { ip: "ip", name: "ploy", password: PW })).toEqual({ kind: "wrong", storedHashUnreadable: true });
  });

  it("the table refuses a value that is not a versioned scrypt hash", async () => {
    expect(await pgErrorCode(sql`INSERT INTO user_password (user_id, hash, changed_at) VALUES ('b', 'plain', now())`)).toBe("23514");
  });

  it("a database failure says neither the password nor the hash", async () => {
    const err = await setPassword(db, "no-such-user", PW, T0).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(AuthStoreError);
    const text = `${String(err)} ${JSON.stringify(err)} ${Object.values(err as object).join(" ")}`;
    expect(text).not.toContain(PW);
    expect(text).not.toContain("scrypt$");
    expect((err as Error).cause).toBeUndefined();
  });
});

describe("findLogin", () => {
  it("null for an unknown key; hash null for a learner without a password", async () => {
    expect(await findLogin(db, "nobody")).toBeNull();
    await setLoginName(db, "b", "Bee");
    expect(await findLogin(db, "bee")).toEqual({ userId: "b", hash: null });
    await setPassword(db, "b", PW, T0);
    expect((await findLogin(db, "bee"))?.hash).toMatch(/^scrypt\$/);
  });
});

describe("attemptLogin with the real store", () => {
  it("right password: a session that reads back as this learner; wrong or unknown: no session", async () => {
    await setLoginName(db, "local", "Ploy");
    await setPassword(db, "local", PW, T0);
    const deps = loginDeps(db, createLoginThrottle({ now: () => T0.getTime() }), () => T0);
    expect(await attemptLogin(deps, { ip: "ip", name: "ploy", password: "wrong password" })).toEqual({ kind: "wrong" });
    expect(await attemptLogin(deps, { ip: "ip", name: "nobody", password: PW })).toEqual({ kind: "wrong" });
    expect(await sql`SELECT 1 FROM sessions`).toHaveLength(0);
    const ok = await attemptLogin(deps, { ip: "ip", name: " PLOY ", password: PW });
    expect(ok.kind).toBe("ok");
    if (ok.kind !== "ok") return;
    expect(ok.userId).toBe("local");
    expect(await readSession(db, ok.token, T0)).toMatchObject({ userId: "local" });
  });

  it("a successful login also clears up to 100 expired sessions (there is no cron)", async () => {
    await setLoginName(db, "local", "Ploy");
    await setPassword(db, "local", PW, T0);
    await setPassword(db, "b", "b's long password", T0);
    for (let i = 0; i < 3; i++) await createSession(db, "b", new Date("2024-01-01T00:00:00Z"));
    const deps = loginDeps(db, createLoginThrottle({ now: () => T0.getTime() }), () => T0);
    expect((await attemptLogin(deps, { ip: "ip", name: "ploy", password: PW })).kind).toBe("ok");
    expect(await sql`SELECT user_id FROM sessions`).toEqual([{ user_id: "local" }]);
  });
});
