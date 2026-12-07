// The service worker against a production build (docs/ARCHITECTURE.md 3.2): a page opened online still opens and works
// with no connection, a page never opened shows the Thai offline page, the API is never served from a cache, and once the
// connection is back the app answers from the server again.
//
// Every other spec runs with service workers BLOCKED (playwright.config.ts) so a stored page can never hide a regression;
// this file alone allows them. Each test gets a new browser context, so the worker and its caches start empty here.
//
// Order: runs after lesson.spec.ts and nav.spec.ts, before replay/review/zz-checkpoint. It must leave the shared learner
// as it found it (day 1 the only finished day): it plays a few steps of day 2 OFFLINE only, and those answers wait in the
// page's in-memory queue, which is thrown away when the page navigates elsewhere while still offline. Nothing is sent.
import fs from "node:fs";
import path from "node:path";
import { expect, request, test } from "@playwright/test";
import { SLOW, ensureDayOneFinished, expectNoHorizontalScroll, playStep, stepLabel } from "./helpers/day1";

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

  // back online: "ลองใหม่" loads the real page from the server
  await context.setOffline(false);
  await page.getByRole("link", { name: "ลองใหม่" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "ติดตั้งแอปลงหน้าจอโฮม" })).toBeVisible(SLOW);
  expect(await page.evaluate(() => fetch("/api/health").then((r) => r.status))).toBe(200);
});
