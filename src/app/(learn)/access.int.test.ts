// @vitest-environment node
// What a page reads about the signed-in learner (login PR 4): the learner comes from the session cookie only, and the
// profile row is created on that learner's first signed-in request (docs/plans/login-plan.md B: "the profile is created at
// first sign-in"; the request that follows the sign-in). A signed-in learner without a profile row never crashes a page.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import { cleanDatabase, connectTestDb, testDatabaseUrl } from "@/db/test-utils";
import { NotSignedInError } from "@/lib/auth/errors";
import { testSession } from "@/lib/server/test-helpers";

const jar = vi.hoisted(() => ({ token: null as string | null }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (n === "ezh_session" && jar.token ? { name: n, value: jar.token } : undefined) }),
  headers: async () => new Headers(),
}));

const { getAccent, getCurrentDay } = await import("./access");
const { sql, db } = connectTestDb();

beforeAll(() => {
  // the pages use the app's own client (getDb), which reads DATABASE_URL: point it at the test database.
  process.env.DATABASE_URL = testDatabaseUrl();
});
beforeEach(async () => {
  await cleanDatabase(sql);
  jar.token = null;
});
afterAll(async () => {
  await cleanDatabase(sql);
  await closeDb();
  await sql.end();
});

describe("getCurrentDay", () => {
  it("signed out: NotSignedInError, and no learner or profile is created", async () => {
    await expect(getCurrentDay()).rejects.toBeInstanceOf(NotSignedInError);
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM profiles`;
    expect(n).toBe(0);
  });

  it("the owner signed in without a profile row yet: the first request creates it at day 1", async () => {
    jar.token = await testSession(db, { profile: false });
    expect((await sql`SELECT count(*)::int AS n FROM profiles`)[0].n).toBe(0);
    expect(await getCurrentDay()).toBe(1);
    expect((await sql`SELECT user_id FROM profiles`).map((r) => r.user_id)).toEqual(["local"]);
  });

  it("a second learner (not the owner) signed in for the first time gets a profile of their own", async () => {
    jar.token = await testSession(db, { userId: "ploy", name: "Ploy", owner: false, profile: false });
    expect(await getCurrentDay()).toBe(1);
    expect((await sql`SELECT user_id FROM profiles`).map((r) => r.user_id)).toEqual(["ploy"]);
  });

  it("returns the signed-in learner's profiles.current_day", async () => {
    jar.token = await testSession(db);
    await sql`UPDATE profiles SET current_day = 4 WHERE user_id = 'local'`;
    expect(await getCurrentDay()).toBe(4);
  });
});

describe("getAccent", () => {
  it("defaults to us", async () => {
    jar.token = await testSession(db);
    expect(await getAccent()).toBe("us");
  });

  it("returns profiles.accent", async () => {
    jar.token = await testSession(db);
    await sql`UPDATE profiles SET accent = 'uk' WHERE user_id = 'local'`;
    expect(await getAccent()).toBe("uk");
  });
});
