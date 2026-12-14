// @vitest-environment node
// Sign in and out against a real Postgres (docs/plans/login-plan.md D, E): the cookie the route sets is the session the
// proxy and getCurrentUserId() accept; logout removes the row; wrong name and wrong password look the same.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql as dsql } from "drizzle-orm";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { setOwnerAccount } from "@/lib/auth/accounts";
import { createLoginThrottle } from "@/lib/auth/throttle";
import { readSessionToken } from "@/lib/auth/cookie";
import { authRouteDeps, handleLogin, handleLogout } from "./auth-handler";
import { learnerForToken, userIdForToken } from "./current-user";
import { ensureLocalUser } from "./current-user";
import { hasAnyLogin } from "@/lib/auth/accounts";

const { sql, db } = connectTestDb();
const NOW = new Date("2026-12-14T03:00:00Z");
const PASSWORD = "throwaway-int-pass-5521";

beforeEach(() => cleanDatabase(sql));
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

const post = (url: string, body: unknown, cookie?: string) =>
  new Request(`http://localhost${url}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", "x-ezh-peer": "172.18.0.1", "x-ezh-xff": "", "x-ezh-proxy": "", ...(cookie ? { cookie } : {}) },
  });

async function owner() {
  await ensureLocalUser(db, NOW);
  await setOwnerAccount(db, "local", "Pim", PASSWORD, NOW);
}

describe("sign in and out (real database)", () => {
  it("no account with a password yet: hasAnyLogin is false (the first-run screen); after user-owner it is true", async () => {
    expect(await hasAnyLogin(db)).toBe(false);
    await ensureLocalUser(db, NOW); // the learner exists (old data) but has no name or password
    expect(await hasAnyLogin(db)).toBe(false);
    await setOwnerAccount(db, "local", "Pim", PASSWORD, NOW);
    expect(await hasAnyLogin(db)).toBe(true);
  });

  it("the right password gives a cookie whose token is the owner's live session; the owner keeps the id `local`", async () => {
    await owner();
    const deps = authRouteDeps(db, createLoginThrottle(), () => NOW);
    const res = await handleLogin(post("/api/auth/login", { name: "pim", password: PASSWORD }), deps);
    expect(res.status).toBe(200);
    const token = readSessionToken(res.headers.get("set-cookie")!.split(";")[0]);
    expect(token).not.toBeNull();
    expect(await userIdForToken(db, token!, NOW)).toBe("local");
    expect(await learnerForToken(db, token!, NOW)).toEqual({ id: "local", name: "Pim", isOwner: true });
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM sessions WHERE user_id = 'local'`;
    expect(n).toBe(1);
  });

  it("a wrong password and an unknown name get the same 401 and write no session", async () => {
    await owner();
    const deps = authRouteDeps(db, createLoginThrottle(), () => NOW);
    const wrong = await handleLogin(post("/api/auth/login", { name: "Pim", password: "not-the-password" }), deps);
    const unknown = await handleLogin(post("/api/auth/login", { name: "Nobody", password: PASSWORD }), deps);
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM sessions`;
    expect(n).toBe(0);
  });

  it("five wrong tries from one device: the sixth is 429 with a wait, even with the right password", async () => {
    await owner();
    const deps = authRouteDeps(db, createLoginThrottle(), () => NOW);
    for (let i = 0; i < 5; i++) expect((await handleLogin(post("/api/auth/login", { name: "Pim", password: `wrong-${i}-xxxxxx` }), deps)).status).toBe(401);
    const res = await handleLogin(post("/api/auth/login", { name: "Pim", password: PASSWORD }), deps);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("logout deletes this device's session row and the token no longer works", async () => {
    await owner();
    const deps = authRouteDeps(db, createLoginThrottle(), () => NOW);
    const a = readSessionToken((await handleLogin(post("/api/auth/login", { name: "Pim", password: PASSWORD }), deps)).headers.get("set-cookie")!.split(";")[0])!;
    const b = readSessionToken((await handleLogin(post("/api/auth/login", { name: "Pim", password: PASSWORD }), deps)).headers.get("set-cookie")!.split(";")[0])!;
    const res = await handleLogout(post("/api/auth/logout", {}, `ezh_session=${a}`), deps);
    expect(res.status).toBe(200);
    expect(await userIdForToken(db, a, NOW)).toBeNull();
    expect(await userIdForToken(db, b, NOW)).toBe("local"); // the other device stays signed in
  });

  it("signing in again on the same browser replaces its session: the old token stops working, one row per browser", async () => {
    await owner();
    const deps = authRouteDeps(db, createLoginThrottle(), () => NOW);
    const a = readSessionToken((await handleLogin(post("/api/auth/login", { name: "Pim", password: PASSWORD }), deps)).headers.get("set-cookie")!.split(";")[0])!;
    const res = await handleLogin(post("/api/auth/login", { name: "Pim", password: PASSWORD }, `ezh_session=${a}`), deps);
    const b = readSessionToken(res.headers.get("set-cookie")!.split(";")[0])!;
    expect(await userIdForToken(db, a, NOW)).toBeNull();
    expect(await userIdForToken(db, b, NOW)).toBe("local");
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM sessions`;
    expect(n).toBe(1);
  });

  it("an expired session is not a user, and a learner removed from the database takes its sessions with it", async () => {
    await owner();
    const deps = authRouteDeps(db, createLoginThrottle(), () => NOW);
    const t = readSessionToken((await handleLogin(post("/api/auth/login", { name: "Pim", password: PASSWORD }), deps)).headers.get("set-cookie")!.split(";")[0])!;
    expect(await userIdForToken(db, t, new Date(NOW.getTime() + 366 * 86_400_000))).toBeNull();
    await db.execute(dsql`DELETE FROM "user" WHERE id = 'local'`);
    expect(await userIdForToken(db, t, NOW)).toBeNull();
    expect(await learnerForToken(db, t, NOW)).toBeNull();
  });

  it("a malformed or unknown token is null without an error", async () => {
    expect(await userIdForToken(db, "nope", NOW)).toBeNull();
    expect(await userIdForToken(db, "z".repeat(43), NOW)).toBeNull();
  });
});
