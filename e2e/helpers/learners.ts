// Helpers for the specs where two learners share one browser (docs/plans/login-plan.md K, PR 6): signing in and out through
// the real pages, reading this device's offline queue, and asking the e2e database whose an answer became.
import { expect, type Page } from "@playwright/test";
import postgres from "postgres";
import { E2E_LEARNERS } from "./auth";
import { SLOW } from "./day1";
import { assertE2eDatabase } from "./due";

export type Learner = (typeof E2E_LEARNERS)[keyof typeof E2E_LEARNERS];

/** Signs in on /login (?next=) the way a person does; the page then makes a full load of `next`. */
export async function signIn(page: Page, who: Learner, next = "/") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("ชื่อ").fill(who.name);
  await page.getByLabel("รหัสผ่าน").fill(who.password);
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect.poll(() => new URL(page.url()).pathname, SLOW).toBe(next);
}

/** Signs out from /settings; with answers still waiting, confirms the second step (they are kept on the device). */
export async function signOut(page: Page, expectWaiting?: number) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "ออกจากระบบ", exact: true }).click();
  if (expectWaiting !== undefined) {
    await expect(page.getByText(`มี ${expectWaiting} รายการยังไม่ได้ส่ง จะส่งเมื่อคุณเข้าสู่ระบบอีกครั้งในเครื่องนี้`)).toBeVisible(SLOW);
    await page.getByRole("button", { name: "ออกจากระบบเลย" }).click();
  }
  await expect(page).toHaveURL(/\/login$/, SLOW);
}

export type QueueRecord = { id: string; learner?: { id: string; name: string }; entry: { kind: string; item?: { id: string } } };

/** Every record of the offline queue on this device (IndexedDB `ezh-offline-queue` / `queue`, src/lib/offline/idb-store.ts). */
export const readQueue = (p: Page) =>
  p.evaluate(
    () =>
      new Promise<QueueRecord[]>((resolve, reject) => {
        const open = indexedDB.open("ezh-offline-queue");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("queue")) return (db.close(), resolve([]));
          const all = db.transaction("queue", "readonly").objectStore("queue").getAll();
          all.onsuccess = () => (db.close(), resolve(all.result));
          all.onerror = () => reject(all.error);
        };
      }),
  );

async function withDb<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(assertE2eDatabase(process.env.E2E_DATABASE_URL), { max: 1, onnotice: () => {} });
  try {
    return await run(sql);
  } finally {
    await sql.end();
  }
}

/** attempt id -> the login name of the learner it was stored under (ids not stored are absent). */
export const attemptOwners = (ids: readonly string[]) =>
  withDb(async (sql) => {
    const rows = await sql`SELECT a.id::text AS id, u.login_name FROM attempts a JOIN "user" u ON u.id = a.user_id WHERE a.id::text = ANY(${[...ids]})`;
    return Object.fromEntries(rows.map((r) => [r.id as string, r.login_name as string]));
  });

/** The learner id of a login name (the e2e learners get random ids from user-add). */
export const learnerId = (name: string) => withDb(async (sql) => (await sql`SELECT id FROM "user" WHERE login_name = ${name}`)[0]?.id as string | undefined);

/**
 * Ends every session of a learner on the server, the way an expired session, `prod-user-password` or a sign-out on another
 * device does (the sessions row is gone; the browser still holds its cookie). Returns how many rows went.
 */
export const endSessions = (id: string) => withDb(async (sql) => (await sql`DELETE FROM sessions WHERE user_id = ${id}`).count);
