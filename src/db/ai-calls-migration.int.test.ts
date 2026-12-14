// @vitest-environment node
// ai_calls outlives a removed learner (docs/plans/login-plan.md G): user_id becomes nullable with ON DELETE SET NULL, so
// the household's month total, and with it the cap, stay right after `user-remove`. The migration runs on the owner's
// real database (make prod-update), where ai_calls already has rows: it must keep every row as it is and pass the
// migration-safety guard without the review marker. Built for real: migrations up to 0014 on a scratch database, rows
// for two learners in the OLD shape (plain SQL), then the remaining migrations as `make prod-update` would run them.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { monthSpendMicroUsd } from "@/lib/ai/budget";
import { dropDatabase, recreateDatabase, withDatabaseName } from "./admin";
import { findDestructive } from "./migration-safety";
import { defaultMigrationsFolder, runMigrations } from "./migrate";
import * as schema from "./schema";
import { testDatabaseUrl } from "./test-utils";

const scratchUrl = withDatabaseName(testDatabaseUrl(), `${new URL(testDatabaseUrl()).pathname.slice(1)}_aicalls_scratch`);
const LAST_BEFORE = "0014_login";
const tmp: string[] = [];

type Journal = { entries: { tag: string }[] };
const journal = () => JSON.parse(fs.readFileSync(path.join(defaultMigrationsFolder, "meta", "_journal.json"), "utf8")) as Journal;

function migrationsUpTo(lastTag: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "migrations-"));
  tmp.push(dir);
  const j = journal();
  const last = j.entries.findIndex((e) => e.tag === lastTag);
  if (last < 0) throw new Error(`${lastTag} is not in the journal`);
  const entries = j.entries.slice(0, last + 1);
  fs.mkdirSync(path.join(dir, "meta"));
  fs.writeFileSync(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...j, entries }));
  for (const e of entries) fs.copyFileSync(path.join(defaultMigrationsFolder, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  return dir;
}

/** The migration right after LAST_BEFORE: the one this PR adds. */
function theMigration(): { tag: string; sql: string } {
  const j = journal();
  const e = j.entries[j.entries.findIndex((x) => x.tag === LAST_BEFORE) + 1];
  if (!e) throw new Error(`no migration after ${LAST_BEFORE}`);
  return { tag: e.tag, sql: fs.readFileSync(path.join(defaultMigrationsFolder, `${e.tag}.sql`), "utf8") };
}

const NOW = new Date("2026-12-14T05:00:00.000Z");

afterAll(async () => {
  await dropDatabase(scratchUrl);
  while (tmp.length) fs.rmSync(tmp.pop()!, { recursive: true, force: true });
});

describe("migration 0015: ai_calls.user_id nullable, ON DELETE SET NULL", () => {
  it("is 0015, passes the migration-safety guard without the review marker, writes no row, and touches only ai_calls", () => {
    const m = theMigration();
    expect(m.tag).toMatch(/^0015_/);
    expect(findDestructive(m.sql)).toEqual([]);
    expect(m.sql).not.toMatch(/destructive: reviewed/);
    const code = m.sql
      .split("\n")
      .map((l) => l.replace(/--.*$/, ""))
      .join("\n");
    expect(code.replace(/\bon\s+(delete|update)\s+(no\s+action|cascade|set\s+null|set\s+default|restrict)/gi, "")).not.toMatch(/\b(update|delete|truncate|insert)\b/i);
    expect(code).toMatch(/ALTER TABLE "ai_calls" ALTER COLUMN "user_id" DROP NOT NULL/);
    expect(code).toMatch(/ON DELETE set null/i);
    for (const table of code.match(/(?:ALTER TABLE|ON) "(\w+)"/g) ?? []) expect(table).toMatch(/"ai_calls"$/);
  });

  it("keeps every existing row as it was; afterwards deleting a learner keeps their rows with user_id NULL and the month total unchanged", async () => {
    await recreateDatabase(scratchUrl);
    expect(await runMigrations(scratchUrl, migrationsUpTo(LAST_BEFORE))).toBeGreaterThan(0);
    const sql = postgres(scratchUrl, { max: 2, onnotice: () => {} });
    try {
      await sql.begin(async (tx) => {
        await tx`INSERT INTO "user" (id, name, email, login_name, login_key, is_owner) VALUES ('local', 'Learner', 'local@local.invalid', 'Pim', 'pim', true)`;
        await tx`INSERT INTO "user" (id, name, login_name, login_key) VALUES ('ploy', 'Learner', 'Ploy', 'ploy')`;
        await tx`INSERT INTO profiles (user_id, start_date, current_day) VALUES ('local', '2026-11-25', 20), ('ploy', '2026-12-10', 1)`;
        await tx`INSERT INTO ai_calls (user_id, feature, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_micro_usd, outcome, created_at, finished_at) VALUES
          ('local', 'writing', 'claude-haiku-5-5', 10, 20, 0, 0, 1000, 'ok', '2026-12-02T03:00:00Z', '2026-12-02T03:00:01Z'),
          ('local', 'eval', 'claude-haiku-5-5', 1, 2, 0, 0, 30000, 'ok', '2026-12-03T03:00:00Z', '2026-12-03T03:00:01Z'),
          ('ploy', 'conversation', 'claude-haiku-5-5', 5, 6, 0, 0, 400, 'ok', '2026-12-11T03:00:00Z', '2026-12-11T03:00:01Z'),
          ('ploy', 'writing', 'claude-haiku-5-5', 0, 0, 0, 0, 2500, 'ai_unavailable', '2026-12-12T03:00:00Z', NULL)`;
      });
      const snapshot = () => sql`SELECT t::text AS r FROM ai_calls t ORDER BY 1`;
      const before = (await snapshot()).map((r) => r.r as string);
      expect(before).toHaveLength(4);

      expect(await runMigrations(scratchUrl)).toBe(1);

      expect((await snapshot()).map((r) => r.r as string)).toEqual(before);
      const [col] = await sql`SELECT is_nullable FROM information_schema.columns WHERE table_name = 'ai_calls' AND column_name = 'user_id'`;
      expect(col.is_nullable).toBe("YES");
      const fks = await sql`SELECT rc.delete_rule FROM information_schema.referential_constraints rc JOIN information_schema.table_constraints tc ON tc.constraint_name = rc.constraint_name WHERE tc.table_name = 'ai_calls'`;
      expect(fks.map((f) => f.delete_rule)).toEqual(["SET NULL"]);
      // still refuses a learner that does not exist
      await expect(sql`INSERT INTO ai_calls (user_id, feature, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_micro_usd, outcome) VALUES ('ghost', 'writing', 'm', 0, 0, 0, 0, 0, 'ok')`).rejects.toThrow(/foreign key/);

      const db = drizzle(sql, { schema });
      const total = await monthSpendMicroUsd(db, NOW);
      expect(total).toBe(33_900);

      // what `user-remove` (login PR 6) does to the learner: delete the user row; everything else of theirs cascades
      await sql`DELETE FROM "user" WHERE id = 'ploy'`;
      expect(await sql`SELECT * FROM profiles WHERE user_id = 'ploy'`).toHaveLength(0);
      const rows = await sql`SELECT user_id, feature, cost_micro_usd::int AS cost FROM ai_calls ORDER BY created_at`;
      expect(rows.map((r) => [r.user_id, r.feature, r.cost])).toEqual([
        ["local", "writing", 1000],
        ["local", "eval", 30000],
        [null, "conversation", 400],
        [null, "writing", 2500],
      ]);
      expect(await monthSpendMicroUsd(db, NOW)).toBe(total);
    } finally {
      await sql.end();
    }
  });
});
