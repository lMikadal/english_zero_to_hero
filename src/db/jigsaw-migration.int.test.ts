// @vitest-environment node
// The word-picture migration (docs/PROGRESS.md section 8) runs on the owner's real database, where jigsaw_pieces already
// exists (made by 0008) and may have rows. It renames the column week to picture in place: every row keeps its id, piece,
// cost and time, and its number. This test builds that database for real: migrations 0000-0009 on a scratch database, rows
// written in the OLD shape with plain SQL, then the remaining migrations, as `make prod-update` would run them.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { dropDatabase, recreateDatabase, withDatabaseName } from "./admin";
import { defaultMigrationsFolder, runMigrations } from "./migrate";
import { testDatabaseUrl } from "./test-utils";

const scratchUrl = withDatabaseName(testDatabaseUrl(), `${new URL(testDatabaseUrl()).pathname.slice(1)}_jigsaw_scratch`);
const LAST_BEFORE = "0009_rewards_backfill";
const tmp: string[] = [];

/** A copy of the migrations folder that stops at `lastTag` (journal entries and SQL files). */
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

afterAll(async () => {
  await dropDatabase(scratchUrl);
  while (tmp.length) fs.rmSync(tmp.pop()!, { recursive: true, force: true });
});

describe("migration: jigsaw_pieces.week becomes picture, jigsaw_solved is new", () => {
  it("keeps every existing piece row, with its week number as the picture number", async () => {
    await recreateDatabase(scratchUrl);
    expect(await runMigrations(scratchUrl, migrationsUpTo(LAST_BEFORE))).toBeGreaterThan(0);
    const sql = postgres(scratchUrl, { max: 1, onnotice: () => {} });
    try {
      await sql`INSERT INTO "user" (id, name, email) VALUES ('owner', 'Owner', 'owner@example.com')`;
      const rows = [
        { week: 1, piece: 0, id: "11111111-1111-4111-8111-000000000001", cost: 4 },
        { week: 1, piece: 7, id: "11111111-1111-4111-8111-000000000002", cost: 3 },
        { week: 53, piece: 8, id: "11111111-1111-4111-8111-000000000003", cost: 4 },
      ];
      for (const r of rows) {
        await sql`INSERT INTO jigsaw_pieces (user_id, week, piece, id, cost, bought_at) VALUES ('owner', ${r.week}, ${r.piece}, ${r.id}, ${r.cost}, '2026-12-10T08:00:00Z')`;
      }

      expect(await runMigrations(scratchUrl)).toBeGreaterThan(0);

      const after = await sql`SELECT user_id, picture, piece, id, cost, bought_at FROM jigsaw_pieces ORDER BY id`;
      expect(after.map((r) => ({ week: r.picture, piece: r.piece, id: r.id, cost: r.cost }))).toEqual(rows);
      expect(after.every((r) => r.user_id === "owner" && (r.bought_at as Date).toISOString() === "2026-12-10T08:00:00.000Z")).toBe(true);
      const cols = await sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'jigsaw_pieces' ORDER BY column_name`;
      expect(cols.map((c) => c.column_name)).toEqual(["bought_at", "cost", "id", "picture", "piece", "user_id"]);
      // the new range holds (1..999), the old one (1..53) is gone
      await sql`INSERT INTO jigsaw_pieces (user_id, picture, piece, id, cost) VALUES ('owner', 999, 0, '11111111-1111-4111-8111-000000000004', 4)`;
      await expect(sql`INSERT INTO jigsaw_pieces (user_id, picture, piece, id, cost) VALUES ('owner', 1000, 0, '11111111-1111-4111-8111-000000000005', 4)`).rejects.toThrow(/jigsaw_pieces_picture_range/);
      const constraints = await sql`SELECT conname FROM pg_constraint WHERE conrelid = 'jigsaw_pieces'::regclass ORDER BY conname`;
      expect(constraints.map((c) => c.conname)).toEqual([
        "jigsaw_pieces_cost_positive", "jigsaw_pieces_id_unique", "jigsaw_pieces_picture_range", "jigsaw_pieces_piece_range",
        "jigsaw_pieces_user_id_picture_piece_pk", "jigsaw_pieces_user_id_user_id_fk",
      ]);
      expect(await sql`SELECT * FROM jigsaw_solved`).toHaveLength(0);
    } finally {
      await sql.end();
    }
  });
});
