// @vitest-environment node
// The login migration (docs/plans/login-plan.md B) runs on the owner's real database, where user `local` already has data
// in every table. It may only ADD: two tables, three nullable/defaulted columns, indexes, and email loses NOT NULL. This
// test builds that database for real: migrations up to 0013 on a scratch database, one row per table for `local` in the
// OLD shape (plain SQL), a checksum of every table, then the remaining migrations as `make prod-update` would run them.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { dropDatabase, recreateDatabase, withDatabaseName } from "./admin";
import { findDestructive } from "./migration-safety";
import { defaultMigrationsFolder, runMigrations } from "./migrate";
import { testDatabaseUrl } from "./test-utils";

const scratchUrl = withDatabaseName(testDatabaseUrl(), `${new URL(testDatabaseUrl()).pathname.slice(1)}_login_scratch`);
const LAST_BEFORE = "0013_ai_calls_finished_at";
const tmp: string[] = [];

function migrationsUpTo(lastTag: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "migrations-"));
  tmp.push(dir);
  const journal = JSON.parse(fs.readFileSync(path.join(defaultMigrationsFolder, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const last = journal.entries.findIndex((e) => e.tag === lastTag);
  if (last < 0) throw new Error(`${lastTag} is not in the journal`);
  const entries = journal.entries.slice(0, last + 1);
  fs.mkdirSync(path.join(dir, "meta"));
  fs.writeFileSync(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...journal, entries }));
  for (const e of entries) fs.copyFileSync(path.join(defaultMigrationsFolder, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  return dir;
}

const LOGIN = "0014_login";

/** The migration(s) after LAST_BEFORE up to the login migration: the ones the login PR added (later ones have their own tests). */
function newMigrations(): string[] {
  const journal = JSON.parse(fs.readFileSync(path.join(defaultMigrationsFolder, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const last = journal.entries.findIndex((e) => e.tag === LAST_BEFORE);
  const login = journal.entries.findIndex((e) => e.tag === LOGIN);
  return journal.entries.slice(last + 1, login + 1).map((e) => fs.readFileSync(path.join(defaultMigrationsFolder, `${e.tag}.sql`), "utf8"));
}

/** md5 of every row of every table, over the columns that existed BEFORE the migration, in a stable order. */
async function checksums(sql: postgres.Sql, columns: Map<string, string[]>) {
  const out: Record<string, { rows: number; md5: string }> = {};
  for (const [table, cols] of columns) {
    const list = cols.map((c) => `"${c}"`).join(", ");
    const [r] = await sql.unsafe(`SELECT count(*)::int AS n, md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS h FROM (SELECT ${list} FROM "public"."${table}") t`);
    out[table] = { rows: r.n as number, md5: r.h as string };
  }
  return out;
}

async function columnsByTable(sql: postgres.Sql) {
  const rows = await sql`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`;
  const m = new Map<string, string[]>();
  for (const r of rows) m.set(r.table_name as string, [...(m.get(r.table_name as string) ?? []), r.column_name as string]);
  return m;
}

afterAll(async () => {
  await dropDatabase(scratchUrl);
  while (tmp.length) fs.rmSync(tmp.pop()!, { recursive: true, force: true });
});

describe("migration: login (user columns, user_password, sessions)", () => {
  it("is additive only: passes the migration-safety guard without the review marker, and has no UPDATE/DELETE", () => {
    const files = newMigrations();
    expect(files).toHaveLength(1);
    expect(findDestructive(files[0])).toEqual([]);
    expect(files[0]).not.toMatch(/destructive: reviewed/);
    const code = files[0]
      .split("\n")
      .map((l) => l.replace(/--.*$/, ""))
      .join("\n")
      .replace(/\bon\s+(delete|update)\s+(no\s+action|cascade|set\s+null|set\s+default|restrict)/gi, "");
    expect(code).not.toMatch(/\b(update|delete|truncate|insert)\b/i);
    // the only ALTER of an existing column is email losing NOT NULL
    expect(code.match(/ALTER COLUMN[^;]*/gi)).toEqual(['ALTER COLUMN "email" DROP NOT NULL']);
  });

  it("keeps every row of user `local` in every table unchanged; local is not the owner and cannot sign in yet", async () => {
    await recreateDatabase(scratchUrl);
    expect(await runMigrations(scratchUrl, migrationsUpTo(LAST_BEFORE))).toBeGreaterThan(0);
    const sql = postgres(scratchUrl, { max: 1, onnotice: () => {} });
    try {
      await sql.begin(async (tx) => {
        await tx`INSERT INTO "user" (id, name, email) VALUES ('local', 'Learner', 'local@local.invalid')`;
        await tx`INSERT INTO profiles (user_id, start_date, current_day) VALUES ('local', '2026-11-25', 20)`;
        await tx`INSERT INTO progress (user_id, day, status, score, started_at, completed_at) VALUES ('local', 1, 'done', 0.9, '2026-11-25T08:00:00Z', '2026-11-25T08:30:00Z')`;
        await tx`INSERT INTO attempts (id, user_id, exercise_id, day, skill, exercise_type, correct, tags, answer) VALUES ('11111111-1111-4111-8111-000000000001', 'local', 'd001-vocab-01', 1, 'vocabulary', 'pick', true, '{vocab:v-cat}', '{"a":1}')`;
        await tx`INSERT INTO checkpoint_results (id, user_id, after_day, score, skills, started_at, completed_at) VALUES ('11111111-1111-4111-8111-000000000002', 'local', 30, 0.8, '[]', '2026-12-01T08:00:00Z', '2026-12-01T09:00:00Z')`;
        await tx`INSERT INTO srs_cards (user_id, vocab_id, direction, reps, state) VALUES ('local', 'v-cat', 'en_th', 3, 2)`;
        await tx`INSERT INTO srs_reviews (id, user_id, vocab_id, direction, rating, reviewed_at, state_after) VALUES ('11111111-1111-4111-8111-000000000003', 'local', 'v-cat', 'en_th', 3, '2026-12-02T08:00:00Z', '{}')`;
        await tx`INSERT INTO recordings (user_id, exercise_id, day, object_key) VALUES ('local', 'd001-speak-01', 1, 'rec/1.webm')`;
        await tx`INSERT INTO streaks (user_id, current, longest, last_active_date) VALUES ('local', 5, 9, '2026-12-13')`;
        await tx`INSERT INTO activity_days (user_id, local_date) VALUES ('local', '2026-12-13')`;
        await tx`INSERT INTO check_ins (user_id, local_date, id, checked_in_at, source) VALUES ('local', '2026-12-13', '11111111-1111-4111-8111-000000000004', '2026-12-13T08:00:00Z', 'button')`;
        await tx`INSERT INTO jigsaw_pieces (user_id, picture, piece, id, cost) VALUES ('local', 1, 0, '11111111-1111-4111-8111-000000000005', 4)`;
        await tx`INSERT INTO jigsaw_solved (user_id, picture, id, pieces_open, solved_at) VALUES ('local', 1, '11111111-1111-4111-8111-000000000006', 3, '2026-12-13T09:00:00Z')`;
        await tx`INSERT INTO ai_calls (user_id, feature, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_micro_usd, outcome, finished_at) VALUES ('local', 'writing', 'm', 10, 20, 0, 0, 123, 'ok', now())`;
        await tx`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ('local', 'https://push.example/1', 'k', 'a')`;
        await tx`INSERT INTO reminder_settings (user_id, enabled) VALUES ('local', true)`;
      });
      const before = await columnsByTable(sql);
      const empty = [...before.keys()].filter((t) => !t.startsWith("__"));
      const sums = await checksums(sql, before);
      for (const t of empty) expect(sums[t].rows, `${t} has a row for local`).toBe(1);

      expect(await runMigrations(scratchUrl, migrationsUpTo(LOGIN))).toBe(1);

      expect(await checksums(sql, before)).toEqual(sums);
      const [local] = await sql`SELECT login_name, login_key, is_owner, email FROM "user" WHERE id = 'local'`;
      expect(local).toEqual({ login_name: null, login_key: null, is_owner: false, email: "local@local.invalid" });
      expect(await sql`SELECT * FROM sessions`).toHaveLength(0);
      expect(await sql`SELECT * FROM user_password`).toHaveLength(0);
      // email may now be empty (the second learner has none); the old unique index is kept
      await sql`INSERT INTO "user" (id, name) VALUES ('second', 'Second')`;
      await expect(sql`INSERT INTO "user" (id, name, email) VALUES ('dup', 'D', 'LOCAL@local.invalid')`).rejects.toThrow(/user_email_lower_uidx/);
    } finally {
      await sql.end();
    }
  });

  it("applies cleanly to an empty database: the new tables, columns and indexes exist", async () => {
    await recreateDatabase(scratchUrl);
    expect(await runMigrations(scratchUrl)).toBeGreaterThan(0);
    const sql = postgres(scratchUrl, { max: 1, onnotice: () => {} });
    try {
      const cols = await columnsByTable(sql);
      expect(cols.get("sessions")).toEqual(["id", "user_id", "created_at", "last_seen_at", "expires_at"]);
      expect(cols.get("user_password")).toEqual(["user_id", "hash", "changed_at"]);
      expect(cols.get("user")).toEqual(expect.arrayContaining(["login_name", "login_key", "is_owner"]));
      const idx = await sql`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename IN ('user', 'sessions') ORDER BY indexname`;
      const byName = Object.fromEntries(idx.map((i) => [i.indexname, i.indexdef as string]));
      expect(byName.user_one_owner).toMatch(/UNIQUE INDEX .* WHERE is_owner/);
      expect(byName.user_login_key_unique).toMatch(/UNIQUE INDEX/);
      expect(byName.sessions_user_id_idx).toBeDefined();
      const nullable = await sql`SELECT column_name, is_nullable, column_default FROM information_schema.columns WHERE table_name = 'user' AND column_name IN ('email', 'login_name', 'login_key', 'is_owner') ORDER BY column_name`;
      expect(nullable.map((c) => [c.column_name, c.is_nullable, c.column_default])).toEqual([
        ["email", "YES", null],
        ["is_owner", "NO", "false"],
        ["login_key", "YES", null],
        ["login_name", "YES", null],
      ]);
    } finally {
      await sql.end();
    }
  });
});
