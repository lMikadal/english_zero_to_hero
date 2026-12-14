// The owner's account commands (docs/plans/login-plan.md C): user-owner, user-password, user-list (PR 2), user-add,
// user-remove (PR 6). Prompts go through
// AccountIO (a terminal in scripts/users.ts, scripted answers in the tests). What is printed: names and results only, in
// plain Thai with the English term; never a password, a hash or a database error's own text (describeError).
import * as q from "@/db/queries/auth";
import type { Db } from "@/db/types";
import { LOCAL_USER_ID, ensureLocalUser } from "@/lib/server/local-user";
import { getAccount, listAccounts, otherOwner, setOwnerAccount, setPassword, type AccountSummary } from "./accounts";
import { AuthStoreError, CannotRemoveError, InvalidNameError, NameTakenError, NoOwnerError, OwnerTakenError, PasswordTooLongError } from "./errors";
import { addLearner, blockedMessage, learnerFootprint, newLearnerId, removeLearner, TABLE_LABELS, type FootprintRow } from "./learners";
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
  if (
    e instanceof InvalidNameError ||
    e instanceof NameTakenError ||
    e instanceof PasswordTooLongError ||
    e instanceof OwnerTakenError ||
    e instanceof NoOwnerError ||
    e instanceof CannotRemoveError ||
    e instanceof InputRefused
  )
    return e.message;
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

async function askName(io: AccountIO, current: string | null, ownerId: string, db: Db, label = "ชื่อที่ใช้เข้าสู่ระบบ (login name): "): Promise<string> {
  for (let i = 0; i < TRIES; i++) {
    let raw: string;
    try {
      raw = await io.ask(label);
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

/** user-add (plan B, C, M2): a second learner with a fresh id, a name and a password; nothing else until their first sign-in. */
export function addCommand(db: Db, io: AccountIO, now: Date = new Date()): Promise<number> {
  return guarded(io, async () => {
    // refused before any question while there is no owner (plan B.3: the owner's account comes first)
    if ((await getOwnerId(db)) === undefined) throw new NoOwnerError();
    io.say("เพิ่มผู้เรียนคนใหม่ (add a learner): ตั้งชื่อและรหัสผ่านที่เขาจะใช้เข้าสู่ระบบในแอป");
    const id = newLearnerId();
    const name = await askName(io, null, id, db, "ชื่อของผู้เรียนใหม่ที่ใช้เข้าสู่ระบบ (new learner's login name): ");
    io.say(
      `ต่อไปเป็นรหัสผ่านของ ${name}: ให้ ${name} พิมพ์รหัสผ่านเองได้เลยที่เครื่องนี้ ตัวอักษรไม่แสดงบนจอ และคุณไม่ต้องรู้รหัสนี้ ` +
        "(the new learner may type their own password here)",
    );
    const password = await askNewPassword(io, name);
    const done = await addLearner(db, id, name, password, now);
    io.say(`สร้างบัญชีของ ${done.name} แล้ว (learner added)`);
    io.say(`วันที่ 1 ของ ${done.name} เริ่มในวันที่เข้าสู่ระบบครั้งแรก ก่อนหน้านั้นยังไม่มีข้อมูลเรียน (day 1 starts at the first sign-in)`);
    io.say(`ให้ ${done.name} เปิดแอปบนมือถือของตัวเอง แล้วเข้าสู่ระบบด้วยชื่อ ${done.name} และรหัสที่เพิ่งพิมพ์ (มือถือต้องเข้าถึงแอปผ่าน Tailscale ได้ก่อน ดู docs/DEPLOYMENT.md)`);
    io.say(`${done.name} ไม่เห็นข้อมูลเรียนของคุณ และคุณไม่เห็นของ ${done.name}`);
    return 0;
  });
}

const getOwnerId = (db: Db) => guard("find owner", () => q.selectOwnerId(db));

function footprintLine(r: FootprintRow): string {
  const label = TABLE_LABELS[r.table] ?? r.table;
  const what = r.effect === "kept" ? " เก็บไว้โดยไม่มีชื่อผู้เรียน (kept without the learner)" : r.effect === "blocks" ? " ลบตามไม่ได้ (would block)" : "";
  return `- ${label} (${r.table}): ${r.rows} แถว${what}`;
}

/**
 * user-remove (plan C): pick a learner (never the owner), see how many rows of each table go, read that it cannot be undone,
 * type the learner's name to confirm; then the learner and every row of theirs are deleted in one transaction.
 */
export function removeCommand(db: Db, io: AccountIO, now: Date = new Date()): Promise<number> {
  return guarded(io, async () => {
    const all = await listAccounts(db, now);
    const owners = all.filter((a) => a.isOwner || a.id === LOCAL_USER_ID);
    const learners = all.filter((a) => !a.isOwner && a.id !== LOCAL_USER_ID && a.loginName !== null);
    const ownerNames = owners.map((a) => a.loginName).filter((n): n is string => n !== null);
    if (learners.length === 0) {
      io.say("ไม่มีผู้เรียนที่ลบได้ (มีแต่บัญชีของเจ้าของ ซึ่งลบไม่ได้) ไม่มีอะไรเปลี่ยน (nobody to remove)");
      return 1;
    }
    io.say("ผู้เรียนที่ลบได้ (learners that can be removed):");
    learners.forEach((a, i) => io.say(`${i + 1}. ${a.loginName}`));
    if (ownerNames.length > 0) io.say(`บัญชีของเจ้าของ (${ownerNames.join(", ")}) ลบไม่ได้`);
    let chosen: AccountSummary | undefined;
    for (let i = 0; i < TRIES && !chosen; i++) {
      let answer: string;
      try {
        answer = await io.ask("พิมพ์ชื่อ หรือหมายเลขในรายการ ของผู้เรียนที่จะลบ (name or number): ");
      } catch (e) {
        if (!(e instanceof InputRefused)) throw e;
        io.say(e.message);
        continue;
      }
      chosen = pick(learners, answer);
      if (!chosen) io.say(!/^\s*\d+\s*$/.test(answer) && pick(owners, answer) ? "บัญชีของเจ้าของลบไม่ได้ เลือกผู้เรียนในรายการ (the owner cannot be removed)" : "ไม่พบชื่อนี้ในรายการ (no such name)");
    }
    if (!chosen) throw new GaveUp();
    const name = chosen.loginName!;
    const footprint = await learnerFootprint(db, chosen.id);
    io.say(`จะลบบัญชี ${name} และข้อมูลทั้งหมดของ ${name} (will delete):`);
    const shown = footprint.filter((r) => r.rows > 0);
    for (const r of shown) io.say(footprintLine(r));
    if (shown.length === 0) io.say("- ไม่มีข้อมูลในตารางใด (no rows)");
    const refused = blockedMessage(footprint);
    if (refused) {
      io.say(refused);
      return 1;
    }
    io.say(
      `คำเตือน: การลบนี้ย้อนกลับไม่ได้ (irreversible) ข้อมูลเรียนทั้งหมดของ ${name} จะหายถาวร ` +
        "กู้คืนได้จาก backup ทั้งฐานข้อมูลเท่านั้น ซึ่งย้อนข้อมูลของทุกคนกลับไปพร้อมกัน",
    );
    const typed = await io.ask(`พิมพ์ชื่อ ${name} ให้ตรงทั้งชื่อเพื่อยืนยันการลบ หรือกด Enter เพื่อยกเลิก (type the name to confirm): `);
    let same = false;
    try {
      same = displayName(typed) === name;
    } catch {
      same = false;
    }
    if (!same) {
      io.say("ชื่อไม่ตรง ยกเลิกแล้ว ไม่ได้ลบอะไร (the name did not match: nothing was deleted)");
      return 1;
    }
    const done = await removeLearner(db, chosen.id);
    const rows = done.footprint.filter((r) => r.effect === "deleted").reduce((n, r) => n + r.rows, 0);
    io.say(`ลบบัญชี ${done.name} และข้อมูลทั้งหมดแล้ว: ${rows} แถว (learner removed)`);
    const sessions = done.footprint.find((r) => r.table === "sessions")?.rows ?? 0;
    io.say(sessions > 0 ? `ออกจากระบบทุกเครื่องของ ${done.name} แล้ว: ${sessions} เครื่อง (sessions ended)` : sessionsLine(done.name, 0));
    for (const r of done.footprint.filter((f) => f.effect === "kept" && f.rows > 0)) {
      io.say(
        r.table === "ai_calls"
          ? `การใช้ AI ของ ${done.name} ${r.rows} ครั้งยังนับในยอดของบ้าน แสดงเป็น "ผู้เรียนที่ลบแล้ว" (AI spend kept without the name)`
          : `${TABLE_LABELS[r.table] ?? r.table} ${r.rows} แถวยังเก็บไว้ โดยไม่มีชื่อผู้เรียน (kept without the learner)`,
      );
    }
    io.say(`ถ้ามือถือของ ${done.name} ยังมีคำตอบที่ยังไม่ได้ส่งค้างอยู่ คำตอบนั้นจะส่งไม่ได้อีก (answers still waiting on their phone can no longer be sent)`);
    return 0;
  });
}

export const COMMANDS = { owner: ownerCommand, password: passwordCommand, list: listCommand, add: addCommand, remove: removeCommand } as const;
export type CommandName = keyof typeof COMMANDS;
