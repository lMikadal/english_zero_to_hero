// The owner's account commands (docs/plans/login-plan.md C, PR 2): user-owner, user-password, user-list. Prompts go through
// AccountIO (a terminal in scripts/users.ts, scripted answers in the tests). What is printed: names and results only, in
// plain Thai with the English term; never a password, a hash or a database error's own text (describeError).
import * as q from "@/db/queries/auth";
import type { Db } from "@/db/types";
import { LOCAL_USER_ID, ensureLocalUser } from "@/lib/server/current-user";
import { getAccount, listAccounts, otherOwner, setOwnerAccount, setPassword, type AccountSummary } from "./accounts";
import { AuthStoreError, InvalidNameError, NameTakenError, OwnerTakenError, PasswordTooLongError } from "./errors";
import { displayName, loginKey } from "./name";
import { newPasswordProblem } from "./password-rules";
import { guard, pgCode } from "./store-guard";
import { InputRefused, PromptCancelled } from "./terminal";

export interface AccountIO {
  /** a visible answer (a name, a number) */
  ask(label: string): Promise<string>;
  /** a hidden answer (a password): never echoed */
  askHidden(label: string): Promise<string>;
  /** one line for the owner */
  say(line: string): void;
}

/** How many times a name or a password may be typed wrong before the command gives up (and writes nothing). */
const TRIES = 3;
const NOTHING_CHANGED = "ไม่มีอะไรเปลี่ยน (nothing changed)";
const CANCELLED = 130;

class GaveUp extends Error {}

const MIGRATE = "สั่ง make prod-update (dev: make db-migrate) แล้วลองคำสั่งนี้ใหม่";

/** Postgres codes the owner can act on: what happened and what to do, in Thai. */
const PG_MESSAGES: Record<string, string> = {
  "42P01": `ฐานข้อมูลยังไม่ได้อัปเดตเป็นรุ่นที่มีบัญชี (database not migrated: 42P01) ${MIGRATE}`,
  "42703": `ฐานข้อมูลยังไม่ได้อัปเดตเป็นรุ่นที่มีบัญชี (database not migrated: 42703) ${MIGRATE}`,
  "23505": `ข้อมูลซ้ำกับที่มีอยู่ (duplicate: 23505) ${NOTHING_CHANGED}`,
  "23503": `ไม่พบผู้เรียนคนนี้แล้ว อาจถูกลบระหว่างนั้น (no such learner: 23503) ${NOTHING_CHANGED}`,
  "23514": `ข้อมูลไม่ผ่านกติกาของฐานข้อมูล (check constraint: 23514) ${NOTHING_CHANGED} ส่งข้อความนี้ให้ผู้ช่วย`,
  "40001": `ฐานข้อมูลไม่ว่างชั่วคราว ลองใหม่อีกครั้ง (serialization failure: 40001) ${NOTHING_CHANGED}`,
  "40P01": `ฐานข้อมูลไม่ว่างชั่วคราว ลองใหม่อีกครั้ง (deadlock: 40P01) ${NOTHING_CHANGED}`,
};

/** A short message for the owner. Never the error's own text, except our auth errors (Thai, no secret by construction). */
export function describeError(e: unknown): string {
  if (e instanceof InvalidNameError || e instanceof NameTakenError || e instanceof PasswordTooLongError || e instanceof OwnerTakenError || e instanceof InputRefused) return e.message;
  const code = pgCode(e);
  if (code !== undefined && /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|CONNECT_TIMEOUT|CONNECTION_[A-Z_]+|57P01|57P03)$/.test(code)) {
    return `เชื่อมต่อฐานข้อมูลไม่ได้ (cannot reach the database: ${code}) เปิดแอปก่อนด้วย make prod-up แล้วลองใหม่ (dev: make up)`;
  }
  if (code === "28P01" || code === "3D000") return `ฐานข้อมูลไม่ยอมรับการเชื่อมต่อ (database refused: ${code}) ตรวจ .env.prod แล้วส่งข้อความนี้ให้ผู้ช่วย`;
  if (code !== undefined && PG_MESSAGES[code]) return PG_MESSAGES[code];
  if (e instanceof AuthStoreError) return `ฐานข้อมูลทำงานไม่สำเร็จ (database error ${e.code ?? "unknown"}) ${NOTHING_CHANGED}`;
  const name = e instanceof Error ? e.name : typeof e;
  return `เกิดข้อผิดพลาดที่ไม่คาดไว้ (unexpected error: ${name})`;
}

async function askName(io: AccountIO, current: string | null, ownerId: string, db: Db): Promise<string> {
  for (let i = 0; i < TRIES; i++) {
    let raw: string;
    try {
      raw = await io.ask("ชื่อที่ใช้เข้าสู่ระบบ (login name): ");
    } catch (e) {
      if (!(e instanceof InputRefused)) throw e;
      io.say(e.message);
      continue;
    }
    if (raw.trim() === "" && current !== null) return current;
    try {
      const name = displayName(raw);
      const taken = await guard("check login name", () => q.otherUserWithKey(db, loginKey(raw), ownerId));
      if (taken) throw new NameTakenError();
      return name;
    } catch (e) {
      if (e instanceof InvalidNameError || e instanceof NameTakenError) io.say(e.message);
      else throw e;
    }
  }
  throw new GaveUp();
}

async function askNewPassword(io: AccountIO, loginName: string): Promise<string> {
  for (let i = 0; i < TRIES; i++) {
    let first: string;
    let again: string;
    try {
      first = await io.askHidden("รหัสผ่านใหม่ (new password, ตัวอักษรไม่แสดงบนจอ): ");
      const problem = newPasswordProblem(first, loginName);
      if (problem) {
        io.say(problem);
        continue;
      }
      again = await io.askHidden("พิมพ์รหัสผ่านอีกครั้ง (again): ");
    } catch (e) {
      if (!(e instanceof InputRefused)) throw e;
      io.say(e.message);
      continue;
    }
    if (again === first) return first;
    io.say("รหัสผ่านสองครั้งไม่ตรงกัน ลองใหม่ (passwords do not match)");
  }
  throw new GaveUp();
}

/** Runs one command body: GaveUp = exit 1, cancelled = exit 130, anything else = a short message and exit 1. */
async function guarded(io: AccountIO, body: () => Promise<number>): Promise<number> {
  try {
    return await body();
  } catch (e) {
    if (e instanceof PromptCancelled) {
      io.say(e.message);
      return CANCELLED;
    }
    if (e instanceof GaveUp) {
      io.say(`พิมพ์ผิดครบ ${TRIES} ครั้ง หยุดก่อน ${NOTHING_CHANGED}`);
      return 1;
    }
    io.say(describeError(e));
    return 1;
  }
}

const sessionsLine = (name: string, n: number) =>
  n > 0 ? `ออกจากระบบทุกเครื่องของ ${name} แล้ว: ${n} เครื่อง (sessions ended)` : `ไม่มีเครื่องไหนเข้าสู่ระบบในชื่อ ${name} อยู่ (no sessions to end)`;

/** user-owner: name + password + owner flag on the existing learner `local` (created with its profile if missing). */
export function ownerCommand(db: Db, io: AccountIO, now: Date = new Date()): Promise<number> {
  return guarded(io, async () => {
    // only one owner: refused before any question (the unique index catches a race: OwnerTakenError from setOwnerAccount)
    if (await otherOwner(db, LOCAL_USER_ID)) throw new OwnerTakenError();
    const current = (await getAccount(db, LOCAL_USER_ID))?.loginName ?? null;
    if (current !== null) io.say(`ชื่อเจ้าของตอนนี้: ${current} (กด Enter เพื่อใช้ชื่อเดิม / Enter keeps it)`);
    const name = await askName(io, current, LOCAL_USER_ID, db);
    const password = await askNewPassword(io, name);
    // a new database has no learner yet: create `local` and its profile the way the app does (nothing before this point writes)
    await ensureLocalUser(db, now);
    const done = await setOwnerAccount(db, LOCAL_USER_ID, name, password, now);
    io.say(`ตั้งชื่อและรหัสผ่านของเจ้าของแล้ว: ${done.name} (owner name and password set)`);
    io.say(sessionsLine(done.name, done.sessionsEnded));
    io.say("ข้อมูลเรียนเดิมทั้งหมดอยู่ในบัญชีนี้ (all your learning data stays in this account)");
    return 0;
  });
}

function pick(accounts: AccountSummary[], answer: string): AccountSummary | undefined {
  const t = answer.trim();
  if (/^\d+$/.test(t)) return accounts[Number(t) - 1];
  let key: string;
  try {
    key = loginKey(t);
  } catch {
    return undefined;
  }
  return accounts.find((a) => a.loginName !== null && loginKey(a.loginName) === key);
}

/** user-password: a new password for a named learner; every session of that learner ends. */
export function passwordCommand(db: Db, io: AccountIO, now: Date = new Date()): Promise<number> {
  return guarded(io, async () => {
    const named = (await listAccounts(db, now)).filter((a) => a.loginName !== null);
    if (named.length === 0) {
      io.say("ยังไม่มีบัญชีที่มีชื่อ ตั้งบัญชีเจ้าของก่อนด้วย make prod-user-owner (dev: make user-owner)");
      return 1;
    }
    io.say("บัญชีที่มี (accounts):");
    named.forEach((a, i) => io.say(`${i + 1}. ${a.loginName}${a.isOwner ? " (เจ้าของ owner)" : ""}`));
    let chosen: AccountSummary | undefined;
    for (let i = 0; i < TRIES && !chosen; i++) {
      let answer: string;
      try {
        answer = await io.ask("พิมพ์ชื่อ หรือหมายเลขในรายการ (name or number): ");
      } catch (e) {
        if (!(e instanceof InputRefused)) throw e;
        io.say(e.message);
        continue;
      }
      chosen = pick(named, answer);
      if (!chosen) io.say("ไม่พบชื่อนี้ในรายการ (no such name)");
    }
    if (!chosen) throw new GaveUp();
    const name = chosen.loginName!;
    const password = await askNewPassword(io, name);
    const ended = await setPassword(db, chosen.id, password, now);
    io.say(`ตั้งรหัสผ่านใหม่ของ ${name} แล้ว (password changed)`);
    io.say(ended > 0 ? `ออกจากระบบทุกเครื่องของ ${name} แล้ว: ${ended} เครื่อง ต้องเข้าสู่ระบบใหม่ด้วยรหัสใหม่ (sessions ended)` : sessionsLine(name, 0));
    io.say("ถ้าเพิ่งพิมพ์รหัสผิดหลายครั้งที่หน้าเข้าสู่ระบบ รออีกไม่เกิน 15 นาทีแล้วลองใหม่ (the sign-in throttle is not cleared by this command)");
    return 0;
  });
}

const BANGKOK = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
const when = (d: Date | null) => (d === null ? "ยังไม่เคย" : BANGKOK.format(d));

/** user-list: names, owner flag, has-password, live sessions, last seen, created. Never a hash. */
export function listCommand(db: Db, io: AccountIO, now: Date = new Date()): Promise<number> {
  return guarded(io, async () => {
    const all = await listAccounts(db, now);
    if (all.length === 0) {
      io.say("ยังไม่มีบัญชี (no accounts yet): ตั้งบัญชีเจ้าของด้วย make prod-user-owner (dev: make user-owner)");
      return 0;
    }
    io.say(`บัญชีทั้งหมด ${all.length} บัญชี (accounts), เวลาเป็นเวลาไทย:`);
    for (const a of all) {
      const name = a.loginName ?? `(ยังไม่ได้ตั้งชื่อ, id ${a.id})`;
      const parts = [
        name + (a.isOwner ? " [เจ้าของ owner]" : ""),
        `รหัสผ่าน: ${a.hasPassword ? "ตั้งแล้ว" : "ยังไม่ตั้ง"}`,
        `เข้าสู่ระบบอยู่ ${a.liveSessions} เครื่อง`,
        `ใช้ล่าสุด ${when(a.lastSeen)}`,
        `สร้าง ${when(a.createdAt)}`,
      ];
      io.say(`- ${parts.join(" | ")}`);
    }
    return 0;
  });
}

export const COMMANDS = { owner: ownerCommand, password: passwordCommand, list: listCommand } as const;
export type CommandName = keyof typeof COMMANDS;
