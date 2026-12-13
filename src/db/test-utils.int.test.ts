// @vitest-environment node
// cleanDatabase runs before almost every integration test (about 600 times a run). It used to TRUNCATE every table: each
// TRUNCATE gives every table, index and TOAST table a new file and leaves the old one behind until the next checkpoint
// (85 files a call). A run left ~50k of them, and the next DROP/CREATE DATABASE (migrate.int.test.ts) waits for an
// immediate checkpoint that fsyncs every one: 11-37 s, past the 20 s test timeout. Emptying with DELETE keeps the files.
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { cleanDatabase, connectTestDb } from "./test-utils";

const { sql } = connectTestDb();
afterAll(() => sql.end());

const publicTables = async () => (await sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`).map((t) => t.tablename as string);

/** The file of every table, index and TOAST table in `public` (relfilenode changes when a relation is given a new file). */
async function files() {
  return sql`
    SELECT c.oid::regclass::text AS rel, pg_relation_filenode(c.oid) AS node
    FROM pg_class c
    LEFT JOIN pg_class owner ON owner.reltoastrelid = c.oid
    WHERE c.relkind IN ('r', 'i', 't') AND (c.relnamespace = 'public'::regnamespace OR owner.relnamespace = 'public'::regnamespace
      OR c.oid IN (SELECT indexrelid FROM pg_index WHERE indrelid IN (SELECT reltoastrelid FROM pg_class WHERE relnamespace = 'public'::regnamespace)))
    ORDER BY 1`;
}

async function fill() {
  const id = `u-${randomUUID()}`;
  await sql`INSERT INTO "user" (id, name, email) VALUES (${id}, 'U', ${`${id}@example.com`})`;
  await sql`INSERT INTO srs_cards (user_id, vocab_id, direction) VALUES (${id}, 'w', 'en_th')`;
  await sql`INSERT INTO srs_reviews (user_id, vocab_id, direction, rating, reviewed_at, state_after) VALUES (${id}, 'w', 'en_th', 3, now(), '{}')`;
  await sql`INSERT INTO check_ins (user_id, local_date, id, checked_in_at, source) VALUES (${id}, '2026-12-01', ${randomUUID()}, now(), 'button')`;
}

describe("cleanDatabase", () => {
  it("empties every table in public, children (srs_reviews -> srs_cards -> user) included", async () => {
    await fill();
    await cleanDatabase(sql);
    for (const t of await publicTables()) {
      const [{ n }] = await sql.unsafe(`SELECT count(*)::int AS n FROM "public"."${t}"`);
      expect(n, t).toBe(0);
    }
  });

  it("gives no table, index or TOAST table a new file (no TRUNCATE): nothing piles up for the next checkpoint", async () => {
    await fill();
    const before = await files();
    expect(before.length).toBeGreaterThan(16);
    await cleanDatabase(sql);
    await cleanDatabase(sql);
    expect(await files()).toEqual(before);
  });
});
