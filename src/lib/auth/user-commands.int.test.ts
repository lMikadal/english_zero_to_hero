// @vitest-environment node
// The owner's account commands against a real Postgres, with scripted answers instead of a terminal
// (docs/plans/login-plan.md C, PR 2): user-owner, user-password, user-list. The real program under a pseudo-terminal:
// users-cli.int.test.ts.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { profiles, user } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { setLoginName, setPassword } from "./accounts";
import { AuthStoreError } from "./errors";
import { verifyPassword } from "./password";
import { createSession } from "./session";
import { PromptCancelled } from "./terminal";
import { describeError, listCommand, ownerCommand, passwordCommand, type AccountIO } from "./user-commands";

const { sql, db } = connectTestDb();
const T0 = new Date("2026-12-14T10:00:00Z");
const PW = "tomato soup 42";
const PW2 = "another long one";

/** Answers the prompts in order (visible and hidden from one list), records what was said and which prompts were hidden. */
function scripted(answers: (string | Error)[]) {
  const said: string[] = [];
  const prompts: { label: string; hidden: boolean }[] = [];
  const next = (label: string, hidden: boolean) => {
    prompts.push({ label, hidden });
    const a = answers.shift();
    if (a === undefined) return Promise.reject(new PromptCancelled());
    return a instanceof Error ? Promise.reject(a) : Promise.resolve(a);
  };
  const io: AccountIO = { ask: (l) => next(l, false), askHidden: (l) => next(l, true), say: (l) => void said.push(l) };
  return { io, said, prompts, text: () => said.join("\n"), left: answers };
}

const row = async (id = "local") =>
  (await sql`SELECT u.login_name, u.login_key, u.is_owner, p.hash, (SELECT count(*)::int FROM sessions s WHERE s.user_id = u.id) AS sessions
             FROM "user" u LEFT JOIN user_password p ON p.user_id = u.id WHERE u.id = ${id}`)[0];
const hashOf = async (id = "local") => (await row(id))?.hash as string | null;

beforeEach(() => cleanDatabase(sql));
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

function expectNoSecret(text: string, ...secrets: string[]) {
  expect(text).not.toMatch(/scrypt\$/);
  for (const s of secrets) expect(text).not.toContain(s);
}

describe("user-owner", () => {
  it("on a new database: creates the local learner with a profile, sets name, password and the owner flag", async () => {
    const s = scripted(["  Ploy  Chan ", PW, PW]);
    expect(await ownerCommand(db, s.io, T0)).toBe(0);
    const r = await row();
    expect(r).toMatchObject({ login_name: "Ploy Chan", login_key: "ploy chan", is_owner: true, sessions: 0 });
    expect(await verifyPassword(PW, r.hash)).toBe(true);
    const [p] = await sql`SELECT start_date, current_day FROM profiles WHERE user_id = 'local'`;
    expect(p.current_day).toBe(1);
    expect(s.text()).toContain("ตั้งชื่อและรหัสผ่านของเจ้าของแล้ว");
    expect(s.text()).toContain("Ploy Chan");
    expect(s.prompts.map((p) => p.hidden)).toEqual([false, true, true]);
    expectNoSecret(s.text(), PW);
  });

  it("the existing learner keeps everything (same id, profile untouched): no data moves", async () => {
    await db.insert(user).values({ id: "local", name: "Learner", email: "local@local.invalid" });
    await db.insert(profiles).values({ userId: "local", startDate: "2026-01-02", currentDay: 77, timezone: "Asia/Bangkok" });
    expect(await ownerCommand(db, scripted(["Ploy", PW, PW]).io, T0)).toBe(0);
    const [p] = await sql`SELECT start_date, current_day FROM profiles WHERE user_id = 'local'`;
    expect(p).toEqual({ start_date: "2026-01-02", current_day: 77 });
    expect((await sql`SELECT count(*)::int AS n FROM "user"`)[0].n).toBe(1);
  });

  it("run again: Enter keeps the name, the new password replaces the old one and every session of the owner ends", async () => {
    await ownerCommand(db, scripted(["Ploy", PW, PW]).io, T0);
    await createSession(db, "local", T0);
    await createSession(db, "local", T0);
    const s = scripted(["", PW2, PW2]);
    expect(await ownerCommand(db, s.io, T0)).toBe(0);
    const r = await row();
    expect(r).toMatchObject({ login_name: "Ploy", is_owner: true, sessions: 0 });
    expect(await verifyPassword(PW2, r.hash)).toBe(true);
    expect(s.text()).toContain("ชื่อเจ้าของตอนนี้: Ploy");
    expect(s.text()).toMatch(/ออกจากระบบ.*2 เครื่อง/);
  });

  it("run again with a new name renames the owner", async () => {
    await ownerCommand(db, scripted(["Ploy", PW, PW]).io, T0);
    expect(await ownerCommand(db, scripted(["Mint", PW, PW]).io, T0)).toBe(0);
    expect(await row()).toMatchObject({ login_name: "Mint", login_key: "mint" });
  });

  it("a name another learner has (any spelling) is refused with a clear message, then another name works", async () => {
    await db.insert(user).values({ id: "b", name: "B", email: "b@example.com" });
    await setLoginName(db, "b", "Fon");
    const s = scripted([" FON ", "Ploy", PW, PW]);
    expect(await ownerCommand(db, s.io, T0)).toBe(0);
    expect(s.text()).toContain("มีชื่อนี้แล้ว");
    expect((await row()).login_name).toBe("Ploy");
  });

  it("an invalid name is explained and asked again", async () => {
    const s = scripted(["Pl​oy", "   ", "Ploy", PW, PW]);
    expect(await ownerCommand(db, s.io, T0)).toBe(0);
    expect(s.text()).toContain("มองไม่เห็น");
    expect(s.text()).toContain("ชื่อว่างไม่ได้");
  });

  it("password problems are explained and asked again: mismatch, too short (refused before the second prompt)", async () => {
    const s = scripted(["Ploy", PW, PW2, "abc12", PW, PW]);
    expect(await ownerCommand(db, s.io, T0)).toBe(0);
    const t = s.text();
    expect(t).toMatch(/ไม่ตรงกัน/);
    expect(t).toMatch(/อย่างน้อย 8/);
    expect(s.left).toEqual([]);
    expect(await verifyPassword(PW, await hashOf())).toBe(true);
    expectNoSecret(t, PW, PW2, "abc12");
  });

  it("a very common password is refused", async () => {
    const s = scripted(["Ploy", "qwertyui", PW, PW]);
    expect(await ownerCommand(db, s.io, T0)).toBe(0);
    expect(s.text()).toMatch(/common/);
    expect(await verifyPassword(PW, await hashOf())).toBe(true);
  });

  it("the password equal to the login name is refused", async () => {
    const s = scripted(["PloyChan", "ploychan", "ploychan1", "ploychan1"]);
    expect(await ownerCommand(db, s.io, T0)).toBe(0);
    expect(s.text()).toMatch(/login name/);
  });

  it("three wrong tries end the command with exit 1 and write nothing", async () => {
    const s = scripted(["Ploy", PW, "x1", PW, "x2", PW, "x3"]);
    expect(await ownerCommand(db, s.io, T0)).toBe(1);
    expect(await row()).toBeUndefined(); // not even the learner row: nothing is written before the last step
    expect(s.text()).toMatch(/ไม่มีอะไรเปลี่ยน/);
  });

  it("cancelled (Ctrl-C / Ctrl-D) at any prompt: exit 130, nothing changed", async () => {
    for (const at of [0, 1, 2]) {
      await cleanDatabase(sql);
      const answers: (string | Error)[] = ["Ploy", PW, PW];
      answers[at] = new PromptCancelled();
      const s = scripted(answers);
      expect(await ownerCommand(db, s.io, T0)).toBe(130);
      expect(await row()).toBeUndefined(); // not even the learner row: nothing is written before the last step
      expect(s.text()).toMatch(/ยกเลิก/);
    }
  });
});

describe("user-password", () => {
  async function twoLearners() {
    await ownerCommand(db, scripted(["Ploy", PW, PW]).io, T0);
    await db.insert(user).values({ id: "b", name: "B", email: "b@example.com" });
    await setLoginName(db, "b", "Fon");
    await setPassword(db, "b", PW, T0);
    await createSession(db, "local", T0);
    await createSession(db, "b", T0);
    await createSession(db, "b", T0);
  }

  it("lists the names, takes a number, sets the password and ends ONLY that learner's sessions", async () => {
    await twoLearners();
    const s = scripted(["2", PW2, PW2]);
    expect(await passwordCommand(db, s.io, T0)).toBe(0);
    expect(s.text()).toMatch(/1\. Ploy \(เจ้าของ/);
    expect(s.text()).toMatch(/2\. Fon/);
    expect(await verifyPassword(PW2, await hashOf("b"))).toBe(true);
    expect((await row("b")).sessions).toBe(0);
    expect((await row("local")).sessions).toBe(1);
    expect(await verifyPassword(PW, await hashOf("local"))).toBe(true);
    expect(s.text()).toContain("ตั้งรหัสผ่านใหม่ของ Fon แล้ว");
    expect(s.text()).toMatch(/ออกจากระบบทุกเครื่องของ Fon แล้ว.*2 เครื่อง/);
    expect(s.text()).toMatch(/15 นาที/);
    expectNoSecret(s.text(), PW, PW2);
  });

  it("takes a name in any spelling; an unknown name is asked again", async () => {
    await twoLearners();
    const s = scripted(["Nobody", "  PLOY ", PW2, PW2]);
    expect(await passwordCommand(db, s.io, T0)).toBe(0);
    expect(s.text()).toMatch(/ไม่พบ/);
    expect(await verifyPassword(PW2, await hashOf("local"))).toBe(true);
  });

  it("refuses the learner's own name as the password", async () => {
    await twoLearners();
    await setLoginName(db, "b", "Fonfonfon");
    const s = scripted(["fonfonfon", "FONFONFON", PW2, PW2]);
    expect(await passwordCommand(db, s.io, T0)).toBe(0);
    expect(s.text()).toMatch(/login name/);
    expect(await verifyPassword(PW2, await hashOf("b"))).toBe(true);
  });

  it("with no named learner yet: says to run user-owner first, exit 1", async () => {
    const s = scripted([]);
    expect(await passwordCommand(db, s.io, T0)).toBe(1);
    expect(s.text()).toContain("prod-user-owner");
  });
});

describe("user-list", () => {
  it("names, owner flag, has-password, live sessions, last seen; never a hash", async () => {
    await ownerCommand(db, scripted(["Ploy", PW, PW]).io, T0);
    await createSession(db, "local", T0);
    await createSession(db, "local", new Date(T0.getTime() - 400 * 86400_000)); // expired: not counted
    await db.insert(user).values({ id: "b", name: "B", email: "b@example.com" });
    const s = scripted([]);
    expect(await listCommand(db, s.io, T0)).toBe(0);
    const t = s.text();
    expect(t).toMatch(/Ploy.*เจ้าของ/);
    expect(t).toMatch(/Ploy.*รหัสผ่าน: ตั้งแล้ว/);
    expect(t).toMatch(/Ploy.*เข้าสู่ระบบอยู่ 1 เครื่อง/);
    expect(t).toMatch(/Ploy.*ใช้ล่าสุด 2026-12-14 17:00/); // Asia/Bangkok
    expect(t).toMatch(/ยังไม่ได้ตั้งชื่อ.*รหัสผ่าน: ยังไม่ตั้ง.*ใช้ล่าสุด ยังไม่เคย/);
    expectNoSecret(t, PW);
    expect(t).not.toMatch(/[0-9a-f]{64}/);
  });

  it("an empty database says so", async () => {
    const s = scripted([]);
    expect(await listCommand(db, s.io, T0)).toBe(0);
    expect(s.text()).toMatch(/ยังไม่มีบัญชี/);
  });
});

describe("describeError: short messages only, never the database's own text", () => {
  it("database errors keep the label and code, connection errors name the cause, anything else only its class", () => {
    expect(describeError(new AuthStoreError("set password", "23505"))).toMatch(/23505/);
    const conn = Object.assign(new Error("connect ECONNREFUSED 10.0.0.1:5432 postgres://ezh:SECRETPW@x/db"), { code: "ECONNREFUSED" });
    expect(describeError(conn)).toMatch(/เชื่อมต่อฐานข้อมูลไม่ได้/);
    expect(describeError(conn)).not.toContain("SECRETPW");
    const odd = new TypeError("params: scrypt$15$8$1$abc$def tomato soup 42");
    expect(describeError(odd)).toContain("TypeError");
    expect(describeError(odd)).not.toMatch(/scrypt|tomato/);
  });
});
