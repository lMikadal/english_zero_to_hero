// The service worker against a production build (docs/ARCHITECTURE.md 3.2): a page opened online still opens and works
// with no connection, a page never opened shows the Thai offline page, the API is never served from a cache, and once the
// connection is back the app answers from the server again.
//
// Every other spec runs with service workers BLOCKED (playwright.config.ts) so a stored page can never hide a regression;
// this file alone allows them. Each test gets a new browser context, so the worker and its caches start empty here.
//
// Order: runs after lesson.spec.ts and nav.spec.ts, before replay/review/zz-checkpoint. It must leave the shared learner
// with day 1 the only FINISHED day: it plays a few steps of day 2 OFFLINE only, never finishing it. Those answers are kept
// in the queue on this device (IndexedDB) and are sent once the connection is back, so day 2 gains a few stored attempts
// and nothing else (no completion, no progress row).
import fs from "node:fs";
import path from "node:path";
import { expect, request, test, type Page } from "@playwright/test";
import { SLOW, ensureDayOneFinished, expectNoHorizontalScroll, playStep, stepLabel } from "./helpers/day1";
import { CLAIM, E2E_LEARNERS } from "./helpers/auth";
import { attemptOwners, endSessions, learnerId, readQueue as readLearnerQueue, signIn, signOut } from "./helpers/learners";

test.use({ serviceWorkers: "allow" });

const baseURL = process.env.BASE_URL ?? "http://localhost:3000";
type Ex = Parameters<typeof playStep>[1];
const day2: { sections: { exercises: Ex[] }[] } = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content/lessons/day-002.json"), "utf8"));
const exercises = day2.sections.flatMap((s) => s.exercises);
// play up to and including the first exercise that is graded on screen without audio ("ถูกต้อง" after "ตรวจคำตอบ")
const upTo = exercises.findIndex((e) => e.type === "read_passage");

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const api = await request.newContext({ baseURL });
  try {
    await ensureDayOneFinished(api, 90_000); // so that day 2 is open even when this file runs on its own
  } finally {
    await api.dispose();
  }
});

// The production build's /sw.js: a real build id (a failed inlining would leave "dev", the same script for every build, so
// no device would ever update) and nothing the bundler could have added that a worker scope does not have.
test("/sw.js of this build carries a build id and stands alone", async ({ request }) => {
  const res = await request.get("/sw.js");
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body.split("\n")[0]).toMatch(/version: "\d{14}-[0-9a-f]{8}"/);
  expect(body).not.toContain('"dev"');
  for (const leftover of ["_async_to_generator", "_ts_", "__turbopack", "__webpack", "require(", "import("]) expect(body, leftover).not.toContain(leftover);
});

test("offline: a page opened before still works, a new page shows the offline page, the API is not cached", async ({ page, context }, info) => {
  test.setTimeout(180_000);
  expect(upTo, "day 2 has a reading exercise").toBeGreaterThan(0);

  // online: the first page registers the worker; wait until it controls the page
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "English Zero to Hero" })).toBeVisible(SLOW);
  await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, SLOW);

  // online: open the lesson through the worker (stored on the way)
  await page.goto("/day/2");
  await expect(stepLabel(page)).toBeVisible(SLOW);

  await context.setOffline(true);
  // the API is never answered from a cache
  const health = await page.evaluate(() => fetch("/api/health").then((r) => `status ${r.status}`, (e: Error) => `failed: ${e.name}`));
  expect(health).toMatch(/^failed/);

  // the lesson reloads from the stored copy and accepts answers
  const reloaded = await page.reload();
  expect(reloaded?.status()).toBe(200);
  expect(reloaded?.fromServiceWorker(), "the reload was answered by the service worker").toBe(true);
  await expect(stepLabel(page)).toBeVisible(SLOW);
  await expectNoHorizontalScroll(page, "/day/2 offline");
  for (const ex of exercises.slice(0, upTo + 1)) {
    await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(ex.instruction.th, SLOW);
    const before = await stepLabel(page).innerText();
    await playStep(page, ex); // a graded step checks "ถูกต้อง" on screen before moving on
    await expect.poll(async () => stepLabel(page).innerText(), SLOW).not.toBe(before);
  }
  await page.screenshot({ path: info.outputPath("day2-offline.png"), fullPage: true });

  // a page never opened on this device: the offline page, at the address that was asked for
  const fresh = await page.goto("/install");
  expect(fresh?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "ไม่มีการเชื่อมต่อ" })).toBeVisible(SLOW);
  expect(new URL(page.url()).pathname).toBe("/install");
  await expectNoHorizontalScroll(page, "offline page");
  await page.screenshot({ path: info.outputPath("offline-page.png"), fullPage: true });

  // back online: the offline page's queue sends the day-2 answers but does NOT refresh (it is not a menu page), so the
  // offline page stays until "ลองใหม่" loads the real page from the server
  await context.setOffline(false);
  await page.getByRole("link", { name: "ลองใหม่" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "ติดตั้งแอปลงหน้าจอโฮม" })).toBeVisible(SLOW);
  expect(await page.evaluate(() => fetch("/api/health").then((r) => r.status))).toBe(200);
});

// Today's lesson is stored from the home page (WarmLesson -> the worker's "ezh-warm"), so a lesson that was NEVER opened on
// this device still opens when the connection is gone by the time "เริ่มบทเรียน" is tapped. Nothing is answered here.
test("today's lesson is stored from the home page and opens offline without having been opened before", async ({ page, context }, info) => {
  test.setTimeout(120_000);
  await page.goto("/");
  const start = page.getByRole("link", { name: "เริ่มบทเรียนวันที่ 2" });
  await expect(start).toBeVisible(SLOW);
  await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, SLOW);
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          // page copies live in ezh-<version>-pages-<generation> (src/lib/sw/worker.ts, login plan F.3)
          for (const name of await caches.keys()) if (/-pages-\d+$/.test(name) && (await (await caches.open(name)).match("/day/2"))) return true;
          return false;
        }),
      SLOW,
    )
    .toBe(true);

  await context.setOffline(true);
  await start.click();
  await expect(stepLabel(page)).toBeVisible(SLOW);
  expect(new URL(page.url()).pathname).toBe("/day/2");
  await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(exercises[0].instruction.th, SLOW);
  await page.screenshot({ path: info.outputPath("day2-warmed-offline.png"), fullPage: true });
  await context.setOffline(false);
});

/** Every record of the offline queue on this device (IndexedDB `ezh-offline-queue` / `queue`, idb-store.ts). */
const readQueue = (p: Page) =>
  p.evaluate(
    () =>
      new Promise<{ id: string; entry: { kind: string; item?: { id: string } } }[]>((resolve, reject) => {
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

// The queue survives closing the app (docs/ARCHITECTURE.md 5.1): answers given offline are written to IndexedDB, the page is
// CLOSED, and the next page opened once online (the home page, not the lesson) restores and sends them. The proof is the
// app's own API: posting the same attempts again answers "duplicate" for every one, so the server stored them.
test("offline answers survive closing the page and are sent from the home page once online", async ({ page, context, request: api }) => {
  test.setTimeout(180_000);
  await page.goto("/day/2");
  await expect(stepLabel(page)).toBeVisible(SLOW);

  await context.setOffline(true);
  for (const ex of exercises.slice(0, upTo + 1)) {
    await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(ex.instruction.th, SLOW);
    const before = await stepLabel(page).innerText();
    await playStep(page, ex);
    await expect.poll(async () => stepLabel(page).innerText(), SLOW).not.toBe(before);
  }
  // the queue's writes are asynchronous: wait until the graded reading answer is on disk
  let records: Awaited<ReturnType<typeof readQueue>> = [];
  await expect
    .poll(async () => (records = await readQueue(page)).filter((r) => r.entry.kind === "attempt").length, SLOW)
    .toBeGreaterThan(0);
  const attempts = records.filter((r) => r.entry.kind === "attempt").map((r) => r.entry.item as { id: string });
  expect(records.every((r) => r.entry.kind === "attempt"), "only answers are queued (the lesson is not finished)").toBe(true);
  await page.close(); // the app is closed with answers still waiting

  await context.setOffline(false);
  const home = await context.newPage();
  const sent: string[] = [];
  home.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/attempts") sent.push(...(r.postDataJSON() as { attempts: { id: string }[] }).attempts.map((a) => a.id));
  });
  // a menu page refreshes itself ONCE after the restored queue was answered (OfflineQueue): a router refresh of "/"
  // (an RSC request that is not a prefetch), with no tap
  const refreshed = home.waitForRequest(
    (r) => r.headers()["rsc"] === "1" && !r.headers()["next-router-prefetch"] && new URL(r.url()).pathname === "/",
    SLOW,
  );
  await home.goto("/");
  await expect(home.getByRole("heading", { level: 1, name: "English Zero to Hero" })).toBeVisible(SLOW);
  // sent from the home page, then deleted from the device
  await expect.poll(async () => (await readQueue(home)).length, SLOW).toBe(0);
  await refreshed;
  expect(sent).toEqual(expect.arrayContaining(attempts.map((a) => a.id)));

  const again = await api.post("/api/attempts", { headers: CLAIM, data: { attempts } });
  expect(again.status()).toBe(200);
  const results = ((await again.json()) as { results: { id: string; status: string }[] }).results;
  expect(results.map((r) => r.status)).toEqual(attempts.map(() => "duplicate"));
});

// A queue the server keeps refusing would block everything behind it, across restarts. /settings is the way out: a card
// with how many items wait and since when, and a two-step discard (docs/ARCHITECTURE.md 5.1). Nothing reaches the server.
test("a queue the server keeps refusing: /settings shows it and discards it in two steps", async ({ page, context }, info) => {
  test.setTimeout(180_000);
  await context.route("**/api/attempts", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  await page.goto("/day/2");
  await expect(stepLabel(page)).toBeVisible(SLOW);
  for (const ex of exercises.slice(0, upTo + 1)) {
    await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(ex.instruction.th, SLOW);
    const before = await stepLabel(page).innerText();
    await playStep(page, ex);
    await expect.poll(async () => stepLabel(page).innerText(), SLOW).not.toBe(before);
  }
  await expect.poll(async () => (await readQueue(page)).length, SLOW).toBeGreaterThan(0);

  await page.goto("/settings"); // a new page: the queue is restored from the device and refused again
  const card = page.getByRole("region", { name: "รายการที่รอส่ง" });
  await expect(card).toBeVisible(SLOW);
  await expect(card).toContainText(/มี \d+ รายการที่ยังไม่ได้ส่งขึ้นเซิร์ฟเวอร์/);
  await expect(card).toContainText("ค้างตั้งแต่");
  await expectNoHorizontalScroll(page, "/settings with a waiting queue");
  await page.screenshot({ path: info.outputPath("settings-queue-card.png"), fullPage: true });

  await page.getByRole("button", { name: "ทิ้งรายการที่ค้างส่ง" }).click();
  await expect(card).toContainText("จะไม่ถูกบันทึก");
  await page.screenshot({ path: info.outputPath("settings-queue-confirm.png"), fullPage: true });
  await page.getByRole("button", { name: /^ยืนยัน ทิ้ง \d+ รายการ$/ }).click();
  await expect(card).toHaveCount(0);
  await expect.poll(async () => (await readQueue(page)).length, SLOW).toBe(0);
});

/** Is a copy of `pathname` in any of this version's page caches (ezh-<version>-pages-<generation>)? */
const pageCached = (p: Page, pathname: string) =>
  p.evaluate(async (want) => {
    for (const name of await caches.keys()) if (/-pages-\d+$/.test(name) && (await (await caches.open(name)).match(want))) return true;
    return false;
  }, pathname);

// Two people on one phone (docs/plans/login-plan.md K offline (3), PR 6): a page learner A opened is stored by the worker;
// after A signs out and B signs in, B with no connection gets the offline page for it, never A's stored copy. The two
// throwaway learners are the ones `make e2e` adds (e2e/helpers/auth.ts); the owner's session is not used here.
test.describe("two learners on one device", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a page A opened is not shown to B offline: the copies are purged when the learner changes", async ({ page, context }, info) => {
    test.setTimeout(180_000);
    await signIn(page, E2E_LEARNERS.a, "/progress");
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, SLOW);
    await page.goto("/progress"); // now under the worker: stored on the way
    await expect.poll(() => pageCached(page, "/progress"), SLOW).toBe(true);

    await signOut(page);
    await signIn(page, E2E_LEARNERS.b, "/");
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, SLOW);
    expect(await pageCached(page, "/progress"), "A's copy is gone after the change of learner").toBe(false);

    await context.setOffline(true);
    await page.goto("/progress");
    await expect(page.getByRole("heading", { level: 1, name: "ไม่มีการเชื่อมต่อ" })).toBeVisible(SLOW);
    await expect(page.locator("body")).not.toContainText(E2E_LEARNERS.a.name);
    await page.screenshot({ path: info.outputPath("b-offline-no-copy-of-a.png"), fullPage: true });
    await context.setOffline(false);
  });
});

// Scene (2) of docs/plans/login-plan.md K: the session ends while the device is offline (expired, a new password, removed
// on another device: here its row is deleted). Back online, the waiting answers get 401 signed_out and STAY on the device;
// signing in again on the same device sends them with nothing more to do (the login page makes a full load, a new queue
// for this learner restores and sends them). Learner C only (A and B belong to two-learners.spec.ts).
const day1: { sections: { exercises: Ex[] }[] } = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content/lessons/day-001.json"), "utf8"));
const day1Exercises = day1.sections.flatMap((s) => s.exercises);
const day1UpTo = day1Exercises.findIndex((e) => e.type === "read_passage");

test.describe("the session ends while offline", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("back online the answers are refused 401 and kept; after signing in they are stored with nothing more to do", async ({ page, context }, info) => {
    test.setTimeout(240_000);
    const C = E2E_LEARNERS.c;
    const cId = await learnerId(C.name);
    expect(cId, "make e2e added learner c").toBeTruthy();
    await signIn(page, C, "/day/1");
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, SLOW);
    await expect(stepLabel(page)).toBeVisible(SLOW);

    await context.setOffline(true);
    for (const ex of day1Exercises.slice(0, day1UpTo + 1)) {
      await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(ex.instruction.th, SLOW);
      const before = await stepLabel(page).innerText();
      await playStep(page, ex);
      await expect.poll(async () => stepLabel(page).innerText(), SLOW).not.toBe(before);
    }
    let kept: Awaited<ReturnType<typeof readLearnerQueue>> = [];
    await expect.poll(async () => (kept = (await readLearnerQueue(page)).filter((r) => r.entry.kind === "attempt")).length, SLOW).toBeGreaterThan(0);
    const ids = kept.map((r) => r.entry.item!.id);
    expect(kept.every((r) => r.learner?.id === cId)).toBe(true);

    // the session ends while the device is offline
    expect(await endSessions(cId!)).toBeGreaterThan(0);

    // back online: the queue sends, the server answers 401 signed_out, and nothing leaves the device
    const refused = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/attempts" && r.status() === 401, SLOW);
    await context.setOffline(false);
    expect(await (await refused).json()).toEqual({ error: "signed_out" });
    expect((await readLearnerQueue(page)).map((r) => r.entry.item?.id)).toEqual(expect.arrayContaining(ids));
    expect(await attemptOwners(ids)).toEqual({});
    await page.screenshot({ path: info.outputPath("signed-out-while-offline.png"), fullPage: true });

    // signing in again on this device: the waiting answers are sent and stored under C, with no other step
    await signIn(page, C, "/");
    await expect.poll(async () => (await readLearnerQueue(page)).length, SLOW).toBe(0);
    await expect.poll(async () => Object.values(await attemptOwners(ids)), SLOW).toEqual(ids.map(() => C.name));
  });
});
