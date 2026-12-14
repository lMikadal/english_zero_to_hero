// @vitest-environment node
// scripts/prod/restore.sh runs scripts/prod/restore-clear-sessions.sql after loading a dump, in the same transaction
// (docs/plans/login-plan.md H): every device signs in again. Here the SQL itself runs against a real Postgres, for a dump
// made after the login tables existed and for one made before (no sessions table: must not fail the restore).
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { dropDatabase, recreateDatabase, withDatabaseName } from "./admin";
import { runMigrations } from "./migrate";
import { testDatabaseUrl } from "./test-utils";

const scratchUrl = withDatabaseName(testDatabaseUrl(), `${new URL(testDatabaseUrl()).pathname.slice(1)}_restore_scratch`);
const clearSql = fs.readFileSync(path.join(import.meta.dirname, "..", "..", "scripts", "prod", "restore-clear-sessions.sql"), "utf8");

afterAll(() => dropDatabase(scratchUrl));

describe("restore-clear-sessions.sql", () => {
  it("deletes every session and touches nothing else (search_path empty, as in a pg_restore script)", async () => {
    await recreateDatabase(scratchUrl);
    await runMigrations(scratchUrl);
    const sql = postgres(scratchUrl, { max: 1, onnotice: () => {} });
    try {
      await sql`INSERT INTO "user" (id, name, email) VALUES ('local', 'L', 'l@x.invalid'), ('b', 'B', 'b@x.invalid')`;
      await sql`INSERT INTO user_password (user_id, hash, changed_at) VALUES ('local', 'scrypt$15$8$1$AAAA$AAAA', now())`;
      for (const [i, u] of ["local", "local", "b"].entries()) {
        await sql`INSERT INTO sessions (id, user_id, created_at, last_seen_at, expires_at) VALUES (${String(i).repeat(64)}, ${u}, now(), now(), now() + interval '1 day')`;
      }
      await sql.begin(async (tx) => {
        // pg_restore's script sets it for the whole session; `true` = only this transaction, so the checks below still work
        await tx.unsafe("SELECT pg_catalog.set_config('search_path', '', true)");
        await tx.unsafe(clearSql);
      });
      expect(await sql`SELECT * FROM sessions`).toHaveLength(0);
      expect(await sql`SELECT id FROM "user" ORDER BY id`).toEqual([{ id: "b" }, { id: "local" }]);
      expect(await sql`SELECT user_id FROM user_password`).toEqual([{ user_id: "local" }]);
    } finally {
      await sql.end();
    }
  });

  it("does nothing (and does not fail) on a database restored from before the login tables existed", async () => {
    await recreateDatabase(scratchUrl);
    const sql = postgres(scratchUrl, { max: 1, onnotice: () => {} });
    try {
      await sql`CREATE TABLE "user" (id text PRIMARY KEY)`;
      await sql.begin(async (tx) => {
        await tx.unsafe(clearSql);
      });
      expect(await sql`SELECT to_regclass('public.sessions') AS t`).toEqual([{ t: null }]);
    } finally {
      await sql.end();
    }
  });
});
