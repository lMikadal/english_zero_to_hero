// Two people on one phone (docs/plans/login-plan.md F.4 "the hardest case", K, PR 6), against the production build at 360px.
// The accounts are the two throwaway learners `make e2e` adds with `prod-user-add` (e2e/helpers/auth.ts); neither is the
// owner, so the shared learner of the other specs is never touched. Service workers stay blocked here (the worker's part,
// a page A opened not shown to B offline, is in offline.spec.ts).
//
// A signs in and answers part of day 1 with no connection; the answers wait on the device. A signs out (online, the server
// still unreachable for answers, so they stay: the sign-out says how many). B signs in on the same browser: B is on day 1 of
// their own with nothing of the owner's, B's settings say A's answers wait, B's own answers are stored under B, and none of
// A's is ever sent while B is signed in. A signs in again: A's answers are sent and stored under A.
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Request } from "@playwright/test";
import { E2E_LEARNERS, E2E_OWNER } from "./helpers/auth";
import { SLOW, expectNoHorizontalScroll, playStep, stepLabel } from "./helpers/day1";
import { attemptOwners, learnerId, readQueue, signIn, signOut } from "./helpers/learners";

test.use({ storageState: { cookies: [], origins: [] } });

type Ex = Parameters<typeof playStep>[1];
const day1: { sections: { exercises: Ex[] }[] } = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content/lessons/day-001.json"), "utf8"));
const exercises = day1.sections.flatMap((s) => s.exercises);
// up to and including the first exercise graded on screen without audio
const upTo = exercises.findIndex((e) => e.type === "read_passage");
const A = E2E_LEARNERS.a;
const B = E2E_LEARNERS.b;

/** Plays day 1 from the first step up to `upTo` (the page is already on /day/1). */
async function playOpening(page: import("@playwright/test").Page) {
  for (const ex of exercises.slice(0, upTo + 1)) {
    await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(ex.instruction.th, SLOW);
    const before = await stepLabel(page).innerText();
    await playStep(page, ex);
    await expect.poll(async () => stepLabel(page).innerText(), SLOW).not.toBe(before);
  }
}

test("A answers offline and signs out; B on the same phone sees A's answers wait and keeps their own; A signs in again and A's are stored under A", async ({ page, context }, info) => {
  test.setTimeout(300_000);
  expect(upTo, "day 1 has a reading exercise").toBeGreaterThan(0);
  const aId = await learnerId(A.name);
  const bId = await learnerId(B.name);
  expect(aId && bId, "make e2e added both learners").toBeTruthy();

  // every answer the browser sends, with the learner it claims to be
  const sent: { claim: string | undefined; ids: string[] }[] = [];
  page.on("request", (r: Request) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/attempts") {
      sent.push({ claim: r.headers()["learner-claim"], ids: (r.postDataJSON() as { attempts: { id: string }[] }).attempts.map((a) => a.id) });
    }
  });

  // A: day 1, answers with no connection
  await signIn(page, A, "/day/1");
  await expect(stepLabel(page)).toBeVisible(SLOW);
  await context.setOffline(true);
  await playOpening(page);
  let aRecords: Awaited<ReturnType<typeof readQueue>> = [];
  await expect.poll(async () => (aRecords = (await readQueue(page)).filter((r) => r.entry.kind === "attempt")).length, SLOW).toBeGreaterThan(0);
  expect(aRecords.every((r) => r.learner?.id === aId), "A's answers are bound to A").toBe(true);
  const aIds = aRecords.map((r) => r.entry.item!.id);

  // back online, but answers cannot reach the server yet: A signs out and the answers stay on this device
  await context.route("**/api/attempts", (route) => route.abort("internetdisconnected"));
  await context.setOffline(false);
  await signOut(page, aRecords.length);
  expect((await readQueue(page)).filter((r) => r.learner?.id === aId).map((r) => r.entry.item?.id)).toEqual(expect.arrayContaining(aIds));
  await context.unroute("**/api/attempts");

  // B on the same browser: day 1 of their own, nothing of the owner's (who finished day 1 in lesson.spec.ts)
  await signIn(page, B, "/");
  await expect(page.getByText("วันที่ 1 / 365")).toBeVisible(SLOW);
  await expect(page.getByRole("link", { name: "เริ่มบทเรียนวันที่ 1" })).toBeVisible();
  // streak 0 and no points: the home of a learner with no data (what a streak-0 learner sees, src/app/(main)/page.tsx)
  await expect(page.getByText("เรียนจบบทแรกวันนี้ สตรีคจะเริ่มนับเป็นวันที่ 1")).toBeVisible();
  await expect(page.getByRole("link", { name: /^แต้ม 0 · เลเวล 1/ })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(E2E_OWNER.name);
  await expect(page.locator("body")).not.toContainText(A.name);
  await expectNoHorizontalScroll(page, "home of the second learner");
  await page.screenshot({ path: info.outputPath("home-learner-b.png"), fullPage: true });

  // B's settings: B's name, and A's answers waiting on this device (no button to drop someone else's)
  await page.goto("/settings");
  await expect(page.getByText(`เข้าสู่ระบบในชื่อ ${B.name}`)).toBeVisible(SLOW);
  const card = page.getByRole("region", { name: "รายการที่รอส่ง" });
  await expect(card).toContainText(`มีคำตอบของ ${A.name} ${aIds.length} รายการรอส่งในเครื่องนี้ จะส่งเมื่อ ${A.name} เข้าสู่ระบบในเครื่องนี้`, SLOW);
  await expect(card.getByRole("button", { name: "ทิ้งรายการที่ค้างส่ง" })).toHaveCount(0);
  await expectNoHorizontalScroll(page, "/settings of B with A's answers waiting");
  await page.screenshot({ path: info.outputPath("settings-b-sees-a-waiting.png"), fullPage: true });

  // B answers online: stored under B; A's answers are still on the device and were never sent
  await page.goto("/day/1");
  await expect(stepLabel(page)).toBeVisible(SLOW);
  await playOpening(page);
  await expect.poll(async () => (await readQueue(page)).filter((r) => r.learner?.id === bId).length, SLOW).toBe(0);
  const bIds = sent.filter((s) => s.claim === bId).flatMap((s) => s.ids);
  expect(bIds.length).toBeGreaterThan(0);
  const bOwners = await attemptOwners(bIds);
  expect(Object.values(bOwners).length).toBe(new Set(bIds).size);
  expect(new Set(Object.values(bOwners))).toEqual(new Set([B.name]));
  expect(sent.filter((s) => s.claim === bId).flatMap((s) => s.ids).filter((id) => aIds.includes(id)), "none of A's answers went out under B").toEqual([]);
  expect(await attemptOwners(aIds)).toEqual({});
  expect((await readQueue(page)).filter((r) => r.learner?.id === aId).length).toBe(aIds.length);

  // A signs in again on this browser: A's waiting answers are sent and stored under A
  await signOut(page);
  await signIn(page, A, "/");
  await expect.poll(async () => (await readQueue(page)).filter((r) => r.learner?.id === aId).length, SLOW).toBe(0);
  await expect.poll(async () => Object.values(await attemptOwners(aIds)), SLOW).toEqual(aIds.map(() => A.name));
  expect(sent.filter((s) => s.ids.some((id) => aIds.includes(id))).every((s) => s.claim === aId), "A's answers only ever went out as A").toBe(true);
});
