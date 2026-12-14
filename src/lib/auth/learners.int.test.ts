// @vitest-environment node
// user-add and user-remove against a real Postgres (docs/plans/login-plan.md B, C, PR 6), with scripted answers instead of
// a terminal (the real program on a pseudo-terminal: users-cli.int.test.ts).
//   add:    a second learner with a fresh random id, a name and a password; NO profile and no learning data until their
//           first sign-in (plan M2); refused before any question while there is no owner.
//   remove: lists the learners (never the owner), shows how many rows of each table go, says it cannot be undone, asks for
//           the name typed out, then deletes the learner and everything of theirs in ONE transaction.
import { randomUUID } from "node:crypto";
import { sql as dsql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { user } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { ensureProfile } from "@/lib/server/local-user";
import { seedEveryLearnerTable } from "@/lib/server/test-helpers";
import { CannotRemoveError, NameTakenError, NoOwnerError } from "./errors";
import { addLearner, effectOf, learnerFootprint, removeLearner } from "./learners";
import { verifyPassword } from "./password";
import { createSession } from "./session";
import { PromptCancelled } from "./terminal";
import { addCommand, ownerCommand, removeCommand, type AccountIO } from "./user-commands";

const { sql, db } = connectTestDb();
const T0 = new Date("2026-12-14T10:00:00Z");
const PW = "tomato soup 42";
const PW_B = "river stone 1234";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function scripted(answers: (string | Error)[]) {
  const said: string[] = [];
  const prompts: { label: string; hidden: boolean; at: number }[] = [];
  const next = (label: string, hidden: boolean) => {
    prompts.push({ label, hidden, at: said.length });
    const a = answers.shift();
    if (a === undefined) return Promise.reject(new PromptCancelled());
    return a instanceof Error ? Promise.reject(a) : Promise.resolve(a);
  };
  const io: AccountIO = { ask: (l) => next(l, false), askHidden: (l) => next(l, true), say: (l) => void said.push(l) };
  return { io, said, prompts, text: () => said.join("\n"), left: answers };
}

/** The tables that point at "user" (what user-remove deletes from), from the database itself. */
async function learnerTables(): Promise<{ table: string; column: string; onDelete: string }[]> {
  return (await sql`
    SELECT c.relname AS table, a.attname AS column, f.confdeltype AS on_delete
    FROM pg_constraint f
    JOIN pg_class c ON c.oid = f.conrelid
    JOIN pg_attribute a ON a.attrelid = f.conrelid AND a.attnum = f.conkey[1]
    WHERE f.contype = 'f' AND f.confrelid = 'public."user"'::regclass
    ORDER BY 1`).map((r) => ({ table: r.table as string, column: r.column as string, onDelete: r.on_delete as string }));
}

/** Rows per table that belong to `userId`. */
async function rowsOf(userId: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of await learnerTables()) out[t.table] = (await sql.unsafe(`SELECT count(*)::int AS n FROM "public"."${t.table}" WHERE "${t.column}" = $1`, [userId]))[0].n;
  return out;
}

const users = async () => (await sql`SELECT id, login_name, is_owner, email FROM "user" ORDER BY created_at, id`).map((r) => ({ ...r }));

beforeEach(() => cleanDatabase(sql));
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

async function owner() {
  expect(await ownerCommand(db, scripted(["Ploy", PW, PW]).io, T0)).toBe(0);
}

/** The owner (with data in every table) and the learner Fon (with data in every table and two signed-in devices). */
async function ownerAndFon(): Promise<string> {
  await owner();
  await seedEveryLearnerTable(db, "local", T0);
  const { id } = await addLearner(db, randomUUID(), "Fon", PW_B, T0);
  await seedEveryLearnerTable(db, id, T0);
  await createSession(db, id, T0);
  await createSession(db, id, T0);
  await createSession(db, "local", T0);
  return id;
}

describe("user-add", () => {
  it("with no owner yet: refused before any question, says to run user-owner first, nothing written", async () => {
    const s = scripted(["Fon", PW_B, PW_B]);
    expect(await addCommand(db, s.io, T0)).toBe(1);
    expect(s.prompts).toEqual([]);
    expect(s.text()).toContain("make prod-user-owner");
    expect(s.text()).toMatch(/ยังไม่มีบัญชีเจ้าของ/);
    expect(await users()).toEqual([]);
    await expect(addLearner(db, randomUUID(), "Fon", PW_B, T0)).rejects.toBeInstanceOf(NoOwnerError);
  });

  it("creates a learner with a fresh random id, the name and the password; not the owner; no profile and no learning data", async () => {
    await owner();
    await seedEveryLearnerTable(db, "local", T0);
    const before = await rowsOf("local");
    const s = scripted(["  Fon  ", PW_B, PW_B]);
    expect(await addCommand(db, s.io, T0)).toBe(0);
    const added = (await users()).find((u) => u.id !== "local")!;
    expect(added.id).toMatch(UUID_V4);
    expect(added).toMatchObject({ login_name: "Fon", is_owner: false, email: null });
    const [{ hash }] = await sql`SELECT hash FROM user_password WHERE user_id = ${added.id}`;
    expect(await verifyPassword(PW_B, hash)).toBe(true);
    // nothing but the account: day 1 starts at the first sign-in
    expect(Object.values(await rowsOf(added.id)).reduce((a, b) => a + b, 0)).toBe(1); // user_password only
    expect((await rowsOf(added.id)).user_password).toBe(1);
    // the owner's data is untouched
    expect(await rowsOf("local")).toEqual(before);
    // the prompts: a visible name, then the hidden password twice; the learner may type it themself
    expect(s.prompts.map((p) => p.hidden)).toEqual([false, true, true]);
    const beforePassword = s.said.slice(0, s.prompts[1].at).join("\n");
    expect(beforePassword).toMatch(/พิมพ์รหัสผ่านเองได้/);
    expect(s.text()).toContain("สร้างบัญชีของ Fon แล้ว");
    expect(s.text()).toMatch(/วันที่ 1 ของ Fon เริ่มในวันที่เข้าสู่ระบบครั้งแรก/);
    expect(s.text()).not.toContain(PW_B);
  });

  it("every learner gets a new id: two learners differ, and a learner added again after removal never gets the old id", async () => {
    await owner();
    const a = await addLearner(db, randomUUID(), "Fon", PW_B, T0);
    const b = await addLearner(db, randomUUID(), "Mint", PW_B, T0);
    expect(a.id).not.toBe(b.id);
    await removeLearner(db, a.id);
    expect(await addCommand(db, scripted(["Fon", PW_B, PW_B]).io, T0)).toBe(0);
    const again = (await users()).find((u) => u.login_name === "Fon")!;
    expect(again.id).toMatch(UUID_V4);
    expect([a.id, b.id, "local"]).not.toContain(again.id);
  });

  it("a name whose key another learner has (any case, spaces) is refused and asked again; three times = exit 1, nothing written", async () => {
    await owner();
    const s = scripted([" PLOY ", "ploy", "Ploy", "Fon"]);
    expect(await addCommand(db, s.io, T0)).toBe(1);
    expect(s.text()).toContain("มีชื่อนี้แล้ว");
    expect(s.left).toEqual(["Fon"]);
    expect((await users()).map((u) => u.id)).toEqual(["local"]);
    await expect(addLearner(db, randomUUID(), "PLOY", PW_B, T0)).rejects.toBeInstanceOf(NameTakenError);
  });

  it("the password rules of user-owner apply (too short, equal to the name, mismatch), and nothing is written until the end", async () => {
    await owner();
    const s = scripted(["Fon", "abc", "fonfonfon", PW_B, "different one 77"]);
    expect(await addCommand(db, s.io, T0)).toBe(1);
    expect(s.text()).toMatch(/อย่างน้อย 8/);
    expect(s.text()).toMatch(/ไม่ตรงกัน/);
    expect((await users()).map((u) => u.id)).toEqual(["local"]);
  });

  it("cancelled at any prompt: exit 130, nothing written", async () => {
    await owner();
    for (const at of [0, 1, 2]) {
      const answers: (string | Error)[] = ["Fon", PW_B, PW_B];
      answers[at] = new PromptCancelled();
      expect(await addCommand(db, scripted(answers).io, T0)).toBe(130);
      expect((await users()).map((u) => u.id)).toEqual(["local"]);
    }
  });

  it("the first sign-in starts day 1 that day (Asia/Bangkok) with default settings, as for the owner", async () => {
    await owner();
    const { id } = await addLearner(db, randomUUID(), "Fon", PW_B, T0);
    await createSession(db, id, T0); // a session can start without a profile
    expect((await sql`SELECT count(*)::int AS n FROM profiles WHERE user_id = ${id}`)[0].n).toBe(0);
    // the first signed-in request (getCurrentUserId) creates it: 18:30 UTC on Dec 14 is Dec 15 in Bangkok
    await ensureProfile(db, id, new Date("2026-12-14T18:30:00Z"));
    const [p] = await sql`SELECT start_date, current_day, timezone, accent FROM profiles WHERE user_id = ${id}`;
    expect(p).toEqual({ start_date: "2026-12-15", current_day: 1, timezone: "Asia/Bangkok", accent: "us" });
  });
});

describe("user-remove", () => {
  it("lists the learners but never the owner, shows the rows of each table, warns in Thai that it cannot be undone BEFORE asking for the name", async () => {
    const fon = await ownerAndFon();
    const s = scripted(["1", "Fon"]);
    expect(await removeCommand(db, s.io, T0)).toBe(0);
    const t = s.text();
    expect(t).toMatch(/1\. Fon/);
    expect(t).not.toMatch(/\d\. Ploy/);
    expect(t).toMatch(/Ploy.*ลบไม่ได้/); // the owner is named as the one account that cannot be removed
    // counts per table, read before the confirmation
    const confirmAt = s.prompts[1].at;
    const shown = s.said.slice(0, confirmAt).join("\n");
    expect(shown).toMatch(/คำตอบ \(attempts\): 2 แถว/);
    expect(shown).toMatch(/เครื่องที่เข้าสู่ระบบอยู่ \(sessions\): 2 แถว/);
    expect(shown).toMatch(/การทบทวนคำศัพท์ \(srs_reviews\): 1 แถว/);
    expect(shown).toMatch(/ย้อนกลับไม่ได้/);
    expect(shown).toMatch(/backup/);
    expect(s.prompts[1].label).toMatch(/พิมพ์ชื่อ Fon/);
    expect(t).toContain("ลบบัญชี Fon และข้อมูลทั้งหมดแล้ว");
    expect(t).toMatch(/ออกจากระบบทุกเครื่องของ Fon แล้ว: 2 เครื่อง/);
    expect((await users()).map((u) => u.id)).toEqual(["local"]);
    expect(fon).toMatch(UUID_V4);
  });

  it("every row of the learner goes, in every table; the owner's rows and session stay; ai_calls: deleted or kept without the learner, as the database says", async () => {
    const fon = await ownerAndFon();
    const ownerBefore = await rowsOf("local");
    const fonBefore = await rowsOf(fon);
    // the seed covers every table that points at "user": a new table must be added to seedEveryLearnerTable
    for (const t of await learnerTables()) expect(fonBefore[t.table], t.table).toBeGreaterThan(0);
    const [{ id: aiRow }] = await sql`SELECT id FROM ai_calls WHERE user_id = ${fon}`;
    const s = scripted(["Fon", "Fon"]);
    expect(await removeCommand(db, s.io, T0)).toBe(0);
    expect(Object.values(await rowsOf(fon)).every((n) => n === 0)).toBe(true);
    expect(await rowsOf("local")).toEqual(ownerBefore);
    const ai = (await learnerTables()).find((t) => t.table === "ai_calls")!;
    const left = await sql`SELECT user_id FROM ai_calls WHERE id = ${aiRow}`;
    if (ai.onDelete === "n") {
      // SET NULL (login plan G, AI PR): the household's spend this month keeps the row, without the learner
      expect(left).toEqual([{ user_id: null }]);
      expect(s.text()).toMatch(/การใช้ AI \(ai_calls\): 1 แถว.*เก็บไว้/);
    } else {
      expect(ai.onDelete).toBe("c");
      expect(left).toEqual([]);
      expect(s.text()).toMatch(/การใช้ AI \(ai_calls\): 1 แถว/);
      expect(s.text()).not.toMatch(/ai_calls.*เก็บไว้/);
    }
  });

  it("the name typed to confirm must match: anything else (another name, empty) deletes nothing, exit 1", async () => {
    const fon = await ownerAndFon();
    const before = await rowsOf(fon);
    for (const typed of ["Fo", "", "Ploy"]) {
      const s = scripted(["Fon", typed]);
      expect(await removeCommand(db, s.io, T0)).toBe(1);
      expect(s.text()).toMatch(/ไม่ได้ลบอะไร/);
      expect(await rowsOf(fon)).toEqual(before);
    }
  });

  it("cancelled at the confirmation: exit 130, nothing deleted", async () => {
    const fon = await ownerAndFon();
    const before = await rowsOf(fon);
    expect(await removeCommand(db, scripted(["1", new PromptCancelled()]).io, T0)).toBe(130);
    expect(await rowsOf(fon)).toEqual(before);
  });

  it("the owner cannot be picked: typing the owner's name says so; three tries = exit 1, nothing deleted", async () => {
    await ownerAndFon();
    const s = scripted(["Ploy", "ploy", "2"]);
    expect(await removeCommand(db, s.io, T0)).toBe(1);
    expect(s.text()).toMatch(/บัญชีของเจ้าของลบไม่ได้/);
    expect((await users()).length).toBe(2);
  });

  it("with no learner but the owner: says there is nobody to remove, exit 1", async () => {
    await owner();
    const s = scripted([]);
    expect(await removeCommand(db, s.io, T0)).toBe(1);
    expect(s.text()).toMatch(/ไม่มีผู้เรียนที่ลบได้/);
    expect(s.prompts).toEqual([]);
  });

  it("removeLearner refuses the owner, the learner `local` and the last account, and an unknown id; nothing deleted", async () => {
    await owner();
    await expect(removeLearner(db, "local")).rejects.toBeInstanceOf(CannotRemoveError);
    await expect(removeLearner(db, randomUUID())).rejects.toBeInstanceOf(CannotRemoveError);
    // an owner flag on another learner (not `local`) is refused too
    await sql`UPDATE "user" SET is_owner = false WHERE id = 'local'`;
    const { id } = await addLearnerUnchecked("Mint");
    await sql`UPDATE "user" SET is_owner = true WHERE id = ${id}`;
    await expect(removeLearner(db, id)).rejects.toThrow(/เจ้าของ/);
    // the last account: only one learner left, not the owner
    await cleanDatabase(sql);
    const only = await addLearnerUnchecked("Solo");
    await expect(removeLearner(db, only.id)).rejects.toThrow(/บัญชีสุดท้าย/);
    expect((await users()).length).toBe(1);
  });

  it("a table that would block the delete or keep orphaned rows: refused before the confirmation, nothing deleted (one transaction)", async () => {
    // a throwaway table inside a transaction that is rolled back: nobody else ever sees it
    class Rollback extends Error {}
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(dsql.raw(`CREATE TABLE zz_block_test (user_id text REFERENCES "user"(id) ON DELETE NO ACTION)`));
        await tx.execute(dsql.raw(`CREATE TABLE zz_orphan_test (user_id text)`));
        await tx.execute(dsql.raw(`INSERT INTO "user" (id, name, is_owner) VALUES ('o', 'O', true), ('x', 'X', false)`));
        await tx.execute(dsql.raw(`INSERT INTO zz_block_test VALUES ('x')`));
        await tx.execute(dsql.raw(`INSERT INTO zz_orphan_test VALUES ('x')`));
        const fp = await learnerFootprint(tx, "x");
        expect(fp.find((r) => r.table === "zz_block_test")).toMatchObject({ rows: 1, effect: "blocks" });
        expect(fp.find((r) => r.table === "zz_orphan_test")).toMatchObject({ rows: 1, effect: "blocks" });
        await expect(removeLearner(tx, "x")).rejects.toThrow(/zz_block_test.*zz_orphan_test|zz_orphan_test.*zz_block_test/);
        expect((await tx.execute(dsql.raw(`SELECT id FROM "user" WHERE id = 'x'`))).length).toBe(1);
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
    expect((await sql`SELECT to_regclass('public.zz_block_test') AS t`)[0].t).toBeNull();
  });
});

describe("effectOf: what deleting the learner does to a table, from pg_constraint.confdeltype", () => {
  it.each([
    ["c", "deleted"],
    ["n", "kept"],
    ["a", "blocks"],
    ["r", "blocks"],
    ["d", "blocks"],
    [null, "blocks"],
  ] as const)("%s -> %s", (code, effect) => {
    expect(effectOf(code)).toBe(effect);
  });
});

/** A learner row with a name and no owner check (to build the refusal cases). */
async function addLearnerUnchecked(name: string) {
  const id = randomUUID();
  await db.insert(user).values({ id, name, loginName: name, loginKey: name.toLowerCase() });
  return { id };
}
