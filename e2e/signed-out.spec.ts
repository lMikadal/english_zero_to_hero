// The signed-out bar (docs/plans/login-plan.md F.4 "กลับมาออนไลน์แล้ว session หมด", I, L.7), against the production build at
// 360px. Learner C answers part of day 1 online (stored), the session then ends on the server (its row is deleted, as an
// expiry, `prod-user-password` or `prod-user-remove` would), C answers the rest of the lesson: those answers are refused with
// 401 signed_out and stay on the device, the page never reloads or leaves by itself, and the end screen shows the bar with a
// link to /login?next=/day/1. Signing in there stores the kept answers under C with nothing more to do.
// Learner C only: two-learners.spec.ts checks the homes of A and B.
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Request } from "@playwright/test";
import { E2E_LEARNERS } from "./helpers/auth";
import { SLOW, done, expectNoHorizontalScroll, playStep, playToEnd, stepLabel } from "./helpers/day1";
import { attemptOwners, endSessions, learnerId, readQueue, signIn } from "./helpers/learners";

test.use({ storageState: { cookies: [], origins: [] } });

type Ex = Parameters<typeof playStep>[1];
const day1: { sections: { exercises: Ex[] }[] } = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content/lessons/day-001.json"), "utf8"));
const exercises = day1.sections.flatMap((s) => s.exercises);
const upTo = exercises.findIndex((e) => e.type === "read_passage");
const C = E2E_LEARNERS.c;

test("the session ends during a lesson: answers are kept, the bar links to sign in, and after signing in they are stored", async ({ page }, info) => {
  test.setTimeout(300_000);
  const cId = await learnerId(C.name);
  expect(cId, "make e2e added learner c").toBeTruthy();
  const sent: string[] = [];
  page.on("request", (r: Request) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/attempts") sent.push(...(r.postDataJSON() as { attempts: { id: string }[] }).attempts.map((a) => a.id));
  });

  // online: the opening of day 1, answered and stored under C
  await signIn(page, C, "/day/1");
  await expect(stepLabel(page)).toBeVisible(SLOW);
  for (const ex of exercises.slice(0, upTo + 1)) {
    await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(ex.instruction.th, SLOW);
    const before = await stepLabel(page).innerText();
    await playStep(page, ex);
    await expect.poll(async () => stepLabel(page).innerText(), SLOW).not.toBe(before);
  }
  await expect.poll(async () => (await readQueue(page)).length, SLOW).toBe(0);
  const first = [...sent];
  expect(first.length).toBeGreaterThan(0);
  await expect.poll(async () => Object.values(await attemptOwners(first)), SLOW).toEqual(first.map(() => C.name));

  // the session ends on the server; the page does not know yet
  expect(await endSessions(cId!)).toBeGreaterThan(0);

  // the rest of the lesson: the answers are refused (401 signed_out) and kept; the page never reloads by itself (playToEnd)
  const refused = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/attempts" && r.status() === 401, SLOW);
  await playToEnd(page, done(page));
  expect(await (await refused).json()).toEqual({ error: "signed_out" });

  // the end screen: one bar that says what happened and where to go, no leaving by itself
  const bar = page.getByRole("status").filter({ hasText: "หลุดจากระบบแล้ว" });
  await expect(bar).toContainText(/มี \d+ รายการยังไม่ได้ส่ง เก็บไว้ในเครื่องนี้แล้ว จะส่งเมื่อเข้าสู่ระบบอีกครั้ง/, SLOW);
  const link = bar.getByRole("link", { name: "เข้าสู่ระบบ" });
  await expect(link).toHaveAttribute("href", `/login?next=${encodeURIComponent("/day/1")}`);
  await expectNoHorizontalScroll(page, "end screen with the signed-out bar");
  await page.screenshot({ path: info.outputPath("signed-out-bar.png"), fullPage: true });
  await page.waitForTimeout(2_000);
  expect(new URL(page.url()).pathname, "the page stays where it is").toBe("/day/1");

  const kept = (await readQueue(page)).filter((r) => r.entry.kind === "attempt");
  expect(kept.length).toBeGreaterThan(0);
  expect(kept.every((r) => r.learner?.id === cId)).toBe(true);
  const keptIds = kept.map((r) => r.entry.item!.id);
  expect(await attemptOwners(keptIds)).toEqual({});

  // the link: /login, back to the lesson after signing in; the kept answers are sent and stored under C
  await link.click();
  await expect(page).toHaveURL(/\/login\?next=%2Fday%2F1$/, SLOW);
  await page.getByLabel("ชื่อ").fill(C.name);
  await page.getByLabel("รหัสผ่าน").fill(C.password);
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect.poll(() => new URL(page.url()).pathname, SLOW).toBe("/day/1");
  await expect.poll(async () => (await readQueue(page)).length, SLOW).toBe(0);
  await expect.poll(async () => Object.values(await attemptOwners(keptIds)), SLOW).toEqual(keptIds.map(() => C.name));
  await expect(page.getByRole("status").filter({ hasText: "หลุดจากระบบ" })).toHaveCount(0);
});
