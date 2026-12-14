// @vitest-environment node
// What happens to a learner's rows when the learner is deleted (make user-remove, docs/plans/login-plan.md C, PR 6), read
// from the migrated test database itself, not from schema.ts: a table that would block the delete or keep orphaned rows of
// a removed learner fails here when its migration is written.
//   - every column named user_id has a foreign key to "user"
//   - every foreign key to "user" is ON DELETE CASCADE, except ai_calls, which may be CASCADE or SET NULL (the AI PR keeps the
//     household's spend of a removed learner without the learner: plan G); user-remove reads the rule at run time and
//     works with either
//   - every such table has a Thai label for the list user-remove shows
import { afterAll, describe, expect, it } from "vitest";
import { connectTestDb } from "@/db/test-utils";
import { TABLE_LABELS } from "@/lib/auth/learners";

const { sql } = connectTestDb();
afterAll(() => sql.end());

const references = async () =>
  (await sql`
    SELECT c.relname AS table, a.attname AS column, f.confdeltype AS on_delete
    FROM pg_constraint f
    JOIN pg_class c ON c.oid = f.conrelid
    JOIN pg_attribute a ON a.attrelid = f.conrelid AND a.attnum = ANY (f.conkey)
    WHERE f.contype = 'f' AND f.confrelid = 'public."user"'::regclass
    ORDER BY 1`).map((r) => ({ table: r.table as string, column: r.column as string, onDelete: r.on_delete as string }));

describe("the tables of a learner and what deleting the learner does to them", () => {
  it("every user_id column in public has a foreign key to \"user\" (no row can outlive its learner unnoticed)", async () => {
    const withoutFk = await sql`
      SELECT c.relname AS table
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND a.attname = 'user_id' AND NOT a.attisdropped
        AND NOT EXISTS (
          SELECT 1 FROM pg_constraint f
          WHERE f.contype = 'f' AND f.conrelid = c.oid AND f.confrelid = 'public."user"'::regclass AND a.attnum = ANY (f.conkey))`;
    expect(withoutFk).toEqual([]);
  });

  it("every foreign key to \"user\" cascades; ai_calls cascades or sets null", async () => {
    const refs = await references();
    expect(refs.map((r) => r.table)).toEqual(expect.arrayContaining(["profiles", "attempts", "srs_cards", "srs_reviews", "sessions", "user_password", "ai_calls"]));
    for (const r of refs) {
      if (r.table === "ai_calls") expect(["c", "n"], r.table).toContain(r.onDelete);
      else expect(r.onDelete, `${r.table}.${r.column}`).toBe("c");
    }
  });

  it("every such table has a Thai label in the list user-remove shows", async () => {
    for (const r of await references()) expect(TABLE_LABELS[r.table], r.table).toMatch(/[฀-๿]/);
  });
});
