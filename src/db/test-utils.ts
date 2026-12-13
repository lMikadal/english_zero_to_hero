// Helpers for integration tests. They only ever talk to the *_test database.
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseName, withDatabaseName } from "./admin";
import * as schema from "./schema";

export function testDatabaseUrl(): string {
  const dev = process.env.DATABASE_URL;
  if (!dev) throw new Error("DATABASE_URL is not set (run tests through `make test`)");
  const name = new URL(dev).pathname.slice(1);
  const base = name.endsWith("_test") ? name.slice(0, -"_test".length) : name;
  return withDatabaseName(dev, `${base}_test`);
}

export function connectTestDb() {
  const url = testDatabaseUrl();
  const name = databaseName(url);
  if (!name.endsWith("_test") || name === databaseName(process.env.DATABASE_URL ?? "")) {
    throw new Error(`refusing to run integration tests against "${name}"`);
  }
  const sql = postgres(url, { max: 4, onnotice: () => {} });
  return { sql, db: drizzle(sql, { schema }) };
}

/**
 * Empty every table in `public` (not only the ones reachable from "user"), children before parents.
 * DELETE, not TRUNCATE: this runs before almost every integration test, and each TRUNCATE gives every table, index and
 * TOAST table a new file, leaving the old one until the next checkpoint. A full run piled up ~50k of them, and the
 * immediate checkpoint that DROP/CREATE DATABASE waits for (migrate.int.test.ts) then took 11-37 s (test-utils.int.test.ts).
 */
export async function cleanDatabase(sql: postgres.Sql) {
  const tables = (await sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`).map((t) => t.tablename as string);
  if (tables.length === 0) return;
  const refs = await sql`
    SELECT child.relname AS child, parent.relname AS parent
    FROM pg_constraint f
    JOIN pg_class child ON child.oid = f.conrelid
    JOIN pg_class parent ON parent.oid = f.confrelid
    WHERE f.contype = 'f' AND f.connamespace = 'public'::regnamespace AND f.conrelid <> f.confrelid`;
  // a table is emptied once no table still to be emptied points at it (a self-reference is fine within one DELETE)
  const order: string[] = [];
  let left = tables;
  while (left.length > 0) {
    const ready = left.filter((t) => !refs.some((r) => r.parent === t && left.includes(r.child as string)));
    if (ready.length === 0) throw new Error(`cleanDatabase: foreign keys form a cycle among ${left.join(", ")}`);
    order.push(...ready);
    left = left.filter((t) => !ready.includes(t));
  }
  await sql.begin(async (tx) => {
    for (const t of order) await tx.unsafe(`DELETE FROM "public"."${t}"`);
  });
}

/** Run a query and return the Postgres error code (23505 unique, 23503 fk, 23514 check, ...). */
export async function pgErrorCode(run: PromiseLike<unknown>): Promise<string | undefined> {
  try {
    await run;
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    return err.cause?.code ?? err.code ?? "unknown";
  }
  return undefined;
}
