// A second learner (docs/plans/login-plan.md B, C, PR 6): user-add creates one, user-remove deletes one with everything of
// theirs. The terminal commands are in ./user-commands.ts; this file is the database side.
//   add:    a fresh random id (randomUUID: never `local`, never an id a removed learner had, the old row is gone and a new
//           UUID is drawn), a name, a password; no profile and no learning data: day 1 starts at the first signed-in request
//           (ensureProfile, src/lib/server/current-user.ts). Refused while there is no owner.
//   remove: what goes is read from the database's own catalog at run time (every column that points at "user" and its
//           ON DELETE rule), so it works whatever a later migration changes, e.g. ai_calls CASCADE or SET NULL (plan G).
//           One transaction: lock the learner, refuse the owner / `local` / the last account, count, refuse if a table
//           would block the delete or keep orphaned rows, delete the user row (the foreign keys take the rest).
import { randomUUID } from "node:crypto";
import * as q from "@/db/queries/auth";
import type { Db, DbOrTx } from "@/db/types";
import { LOCAL_USER_ID } from "@/lib/server/local-user";
import { AuthStoreError, CannotRemoveError, InvalidNameError, NameTakenError, NoOwnerError, PasswordTooLongError } from "./errors";
import { displayName, loginKey } from "./name";
import { hashPassword } from "./password";
import { guard, pgCode } from "./store-guard";

/** The id of a new learner: 122 random bits. */
export const newLearnerId = (): string => randomUUID();

/**
 * Adds a learner with id `id` (newLearnerId()), the login name and the password, in ONE transaction: refused (nothing
 * written) with NoOwnerError while there is no owner, NameTakenError when another learner has the name's key,
 * InvalidNameError for a name the rules refuse. The hash is computed before the transaction.
 */
export async function addLearner(db: Db, id: string, rawName: string, password: string, now: Date): Promise<{ id: string; name: string }> {
  const name = displayName(rawName);
  const key = loginKey(rawName);
  const hash = await hashPassword(password);
  try {
    await db.transaction(async (tx) => {
      if ((await q.selectOwnerId(tx)) === undefined) throw new NoOwnerError();
      if (await q.otherUserWithKey(tx, key, id)) throw new NameTakenError();
      if (id === LOCAL_USER_ID || (await q.userExists(tx, id))) throw new AuthStoreError("add learner: the new id exists", undefined);
      try {
        await q.insertLearner(tx, { id, name, key });
      } catch (e) {
        // the key was free a moment ago: someone took it in between (the unique index on login_key)
        if (pgCode(e) === "23505") throw new NameTakenError();
        throw e;
      }
      await q.upsertPassword(tx, id, hash, now);
    });
  } catch (e) {
    if ([NoOwnerError, NameTakenError, InvalidNameError, PasswordTooLongError, AuthStoreError].some((E) => e instanceof E)) throw e;
    throw new AuthStoreError("add learner", pgCode(e));
  }
  return { id, name };
}

/** What deleting a learner does to a table's rows of that learner. */
export type TableEffect = "deleted" | "kept" | "blocks";

/**
 * From pg_constraint.confdeltype: c (CASCADE) = the rows go with the learner; n (SET NULL) = the rows stay without the
 * learner (ai_calls after the AI PR: the household's spend this month keeps them); a / r (NO ACTION / RESTRICT) would make
 * the delete fail, d (SET DEFAULT) would hand them to some default, null (no foreign key) would leave them orphaned: all
 * three refuse the removal while such a row exists.
 */
export function effectOf(onDelete: string | null): TableEffect {
  if (onDelete === "c") return "deleted";
  if (onDelete === "n") return "kept";
  return "blocks";
}

export type FootprintRow = { table: string; column: string; rows: number; effect: TableEffect };

/** Thai names of the tables for the list user-remove shows (src/db/learner-tables.int.test.ts: every table has one). */
export const TABLE_LABELS: Record<string, string> = {
  profiles: "ข้อมูลผู้เรียน (วันเริ่ม วันปัจจุบัน สำเนียง)",
  progress: "บทเรียนที่เริ่มหรือจบแล้ว",
  attempts: "คำตอบ",
  checkpoint_results: "ผลสอบประจำเดือน",
  srs_cards: "บัตรคำศัพท์สำหรับทบทวน",
  srs_reviews: "การทบทวนคำศัพท์",
  recordings: "เสียงที่อัดไว้",
  streaks: "สตรีค",
  activity_days: "วันที่เรียน",
  check_ins: "การเช็คอิน",
  jigsaw_pieces: "ชิ้นจิ๊กซอว์ที่ซื้อ",
  jigsaw_solved: "ภาพจิ๊กซอว์ที่ทายถูก",
  ai_calls: "การใช้ AI",
  push_subscriptions: "การแจ้งเตือนของเครื่อง",
  reminder_settings: "การตั้งเวลาเตือน",
  sessions: "เครื่องที่เข้าสู่ระบบอยู่",
  user_password: "รหัสผ่าน",
};

/** Every table that holds rows of a learner, how many of `userId`'s, and what deleting the learner does to them. */
export async function learnerFootprint(db: DbOrTx, userId: string): Promise<FootprintRow[]> {
  return guard("count the learner's rows", async () => {
    const out: FootprintRow[] = [];
    for (const c of await q.selectLearnerColumns(db)) {
      out.push({ table: c.table, column: c.column, rows: await q.countRowsOf(db, c.table, c.column, userId), effect: effectOf(c.onDelete) });
    }
    return out;
  });
}

const blocking = (fp: FootprintRow[]) => fp.filter((r) => r.effect === "blocks" && r.rows > 0);

/** The refusal for tables that would block the delete or keep the learner's rows (names the tables; nothing deleted). */
export function blockedMessage(fp: FootprintRow[]): string | null {
  const b = blocking(fp);
  if (b.length === 0) return null;
  return `ลบไม่ได้: ตาราง ${b.map((r) => r.table).join(", ")} มีข้อมูลของผู้เรียนนี้ที่ลบตามไม่ได้ ไม่ได้ลบอะไร ส่งข้อความนี้ให้ผู้ช่วย (these tables would block the delete or keep orphaned rows: nothing was deleted)`;
}

/**
 * Deletes a learner and every row of theirs in ONE transaction (sessions included: every device of theirs is signed out).
 * Refuses with CannotRemoveError, deleting nothing: no such learner, the owner, `local` (the owner's learning data), the last
 * account, or a table that would block or keep rows. Returns the name and the rows per table as counted in the transaction.
 */
export async function removeLearner(db: DbOrTx, userId: string): Promise<{ name: string; footprint: FootprintRow[] }> {
  try {
    return await db.transaction(async (tx) => {
      const target = await q.lockUser(tx, userId);
      if (!target) throw new CannotRemoveError("ไม่พบผู้เรียนคนนี้ อาจถูกลบไปแล้ว ไม่ได้ลบอะไร (no such learner)");
      if (target.isOwner || userId === LOCAL_USER_ID) throw new CannotRemoveError("บัญชีของเจ้าของลบไม่ได้ ไม่ได้ลบอะไร (the owner cannot be removed)");
      if ((await q.countUsers(tx)) <= 1) throw new CannotRemoveError("นี่คือบัญชีสุดท้าย ลบไม่ได้ ไม่ได้ลบอะไร (the last account cannot be removed)");
      const footprint = await learnerFootprint(tx, userId);
      const refused = blockedMessage(footprint);
      if (refused) throw new CannotRemoveError(refused);
      if ((await q.deleteUser(tx, userId)) !== 1) throw new CannotRemoveError("ไม่พบผู้เรียนคนนี้ อาจถูกลบไปแล้ว ไม่ได้ลบอะไร (no such learner)");
      return { name: target.loginName ?? userId, footprint };
    });
  } catch (e) {
    if (e instanceof CannotRemoveError || e instanceof AuthStoreError) throw e;
    throw new AuthStoreError("remove learner", pgCode(e));
  }
}
