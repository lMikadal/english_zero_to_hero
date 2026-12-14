// Every query on a table that holds one learner's data names that learner (docs/plans/login-plan.md PR 6: two learners on
// one database; the owner never sees the partner's progress and the partner never sees the owner's, plan M4).
//
// Static, over every non-test source file in src/ and scripts/: each `.from(T`, `.update(T`, `.delete(T`, `.innerJoin(T` and
// `.leftJoin(T` of a per-learner table T (a table with a user_id column, read from the schema itself) must have `T.userId`
// in the same statement (a where, a join condition). A read that forgot the learner would return everyone's rows and still
// pass every one-learner test; this fails it as soon as it is written. The exceptions are listed below with the reason.
// It is a text check, not a proof: `T.userId` anywhere in the statement satisfies it (a projection or an orderBy too, not only
// a where), and it does not look at `.insert(` or the relational API (`db.query.T`). It catches the common mistake, a read
// with no mention of the learner at all; the two-learner integration tests below are what shows rows do not cross.
// What it also does not see: raw SQL that spells a table name in a string (there is none outside src/db/queries/auth.ts, which is
// exempt), and a filter built in a helper outside the statement (write the condition in the statement instead).
// The query-level isolation tests with two learners: src/db/queries/two-learners.int.test.ts.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repo = path.resolve(import.meta.dirname, "../../..");

/**
 * export name -> table name, for every table with a user_id column (the per-learner tables), read from the schema files'
 * text (this file may not import the tables: ESLint keeps the review and password tables to their modules).
 */
const PER_LEARNER = new Map(
  ["src/db/schema.ts", "src/db/auth-schema.ts"].flatMap((f) => {
    const text = fs.readFileSync(path.join(repo, f), "utf8");
    const starts = [...text.matchAll(/export const (\w+) = pgTable\(\s*"(\w+)"/g)];
    return starts
      .map((m, i) => ({ name: m[1], table: m[2], body: text.slice(m.index ?? 0, starts[i + 1]?.index ?? text.length) }))
      .filter((t) => /"user_id"|\buserId: userId\(\)/.test(t.body))
      .map((t): [string, string] => [t.name, t.table]);
  }),
);

/** Tables whose queries are not "one learner's rows", by design. */
const EXEMPT_TABLES: Record<string, string> = {
  // the AI spend of the household is one monthly cap for everyone (plan G, L4): totals across learners are the point
  aiCalls: "household AI spend (plan G)",
  // the auth store: a session is found by the hash of its token, a password by the learner's id from that session
  sessions: "auth store (src/db/queries/auth.ts)",
  userPassword: "auth store (src/db/queries/auth.ts)",
};

/**
 * Statements that may look a row up by its globally unique request id, whoever it belongs to: the caller compares the
 * returned userId with the signed-in learner and answers 409 id_conflict when it is someone else's (rewards-handler.ts).
 * [file, table, a text the statement contains].
 */
const EXEMPT_STATEMENTS: [string, string, string][] = [
  ["src/db/queries/rewards.ts", "checkIns", "eq(checkIns.id, id)"],
  ["src/db/queries/rewards.ts", "jigsawPieces", "eq(jigsawPieces.id, id)"],
  ["src/db/queries/rewards.ts", "jigsawSolved", "eq(jigsawSolved.id, id)"],
];

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(path.join(repo, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && e.name !== "migrations") out.push(...sources(rel));
    } else if (/\.(ts|tsx|mts|mjs)$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name) && !/test-(helpers|utils|support)\.tsx?$/.test(e.name)) out.push(rel);
  }
  return out;
}

const stripComments = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

/** From `start` to the end of the statement: a `;` at depth 0, or the bracket that closes the one we started inside. */
function statementFrom(text: string, start: number): string {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") {
      depth--;
      if (depth < 0) return text.slice(start, i);
    } else if (c === ";" && depth === 0) return text.slice(start, i);
  }
  return text.slice(start);
}

/** Back to the start of the statement (the `await`/`const`/`return` chain that leads to `.from(`), for joins and wheres written before it. */
function statementBefore(text: string, end: number): string {
  let depth = 0;
  for (let i = end - 1; i >= 0; i--) {
    const c = text[i];
    if (c === ")" || c === "]" || c === "}") depth++;
    else if (c === "(" || c === "[" || c === "{") {
      depth--;
      if (depth < 0) return text.slice(i + 1, end);
    } else if (c === ";" && depth === 0) return text.slice(i + 1, end);
  }
  return text.slice(0, end);
}

type Finding = { file: string; table: string; line: number; snippet: string };

const read = (file: string) => ({ file, text: fs.readFileSync(path.join(repo, file), "utf8") });

function scan(files: { file: string; text: string }[], stats = { checked: 0 }): Finding[] {
  const findings: Finding[] = [];
  const names = [...PER_LEARNER.keys()].join("|");
  const call = new RegExp(`\\.(from|update|delete|innerJoin|leftJoin|rightJoin|fullJoin)\\(\\s*(${names})\\b`, "g");
  for (const { file, text: raw } of files) {
    const text = stripComments(raw);
    for (const m of text.matchAll(call)) {
      const table = m[2];
      if (EXEMPT_TABLES[table]) continue;
      const at = m.index ?? 0;
      const stmt = statementBefore(text, at) + statementFrom(text, at);
      stats.checked++;
      if (stmt.includes(`${table}.userId`)) continue;
      if (EXEMPT_STATEMENTS.some(([f, t, s]) => f === file && t === table && stmt.includes(s))) continue;
      findings.push({ file, table, line: text.slice(0, at).split("\n").length, snippet: stmt.trim().slice(0, 160).replace(/\s+/g, " ") });
    }
  }
  return findings;
}

describe("every query on a per-learner table filters by the learner", () => {
  it("knows the per-learner tables from the schema (a new table with a user_id is checked without editing this file)", () => {
    expect([...PER_LEARNER.values()]).toEqual(
      expect.arrayContaining(["profiles", "progress", "attempts", "checkpoint_results", "srs_cards", "srs_reviews", "streaks", "activity_days", "check_ins", "jigsaw_pieces", "jigsaw_solved"]),
    );
  });

  it("no source file in src/ or scripts/ has a statement on such a table without <table>.userId", () => {
    const files = [...sources("src"), ...sources("scripts")];
    expect(files.length).toBeGreaterThan(100);
    const stats = { checked: 0 };
    expect(scan(files.map(read), stats)).toEqual([]);
    expect(stats.checked, "statements checked (the scan found the queries)").toBeGreaterThan(60);
  });

  it("per-learner tables are imported under their own names (an alias would hide them from this check)", () => {
    const names = [...PER_LEARNER.keys()].join("|");
    const alias = new RegExp(`\\b(${names})\\s+as\\s+\\w+`);
    const offenders = [...sources("src"), ...sources("scripts")].filter((f) => {
      const imports = stripComments(fs.readFileSync(path.join(repo, f), "utf8")).match(/import\s*\{[^}]*\}\s*from\s*["'][^"']*schema["']/g) ?? [];
      return imports.some((i) => alias.test(i));
    });
    expect(offenders).toEqual([]);
  });

  it("would catch a read that forgot the learner, and accepts one that names it", () => {
    const bad = `export const f = (db) => db.select().from(attempts).where(eq(attempts.day, 1));\nexport const g = (db) => db.update(progress).set({ score: 1 });\n`;
    const good = `export async function f(db, userId) {\n  const rows = await db\n    .select()\n    .from(attempts)\n    .where(and(eq(attempts.userId, userId), eq(attempts.day, 1)));\n  return rows;\n}\n`;
    expect(scan([{ file: "bad.ts", text: bad }]).map((f) => f.table)).toEqual(["attempts", "progress"]);
    expect(scan([{ file: "good.ts", text: good }])).toEqual([]);
  });
});
