// Signing in and out at 360px against the production build (docs/plans/login-plan.md K, PR 4). These tests start with NO
// cookie (unlike every other spec, which gets the owner's session from e2e/global-setup.ts) and make their own sessions,
// so signing out here never ends the session the other specs use. The account is the throwaway e2e owner that `make e2e`
// creates (e2e/helpers/auth.ts).
import { expect, test } from "@playwright/test";
import { CLAIM, E2E_OWNER } from "./helpers/auth";
import { SLOW, expectNoHorizontalScroll } from "./helpers/day1";

test.use({ storageState: { cookies: [], origins: [] } });

const loginHeading = (page: import("@playwright/test").Page) => page.getByRole("heading", { level: 1, name: "เข้าสู่ระบบ" });

test("signed out: a page sends you to /login (with the page as next) and the API answers 401", async ({ page, request }) => {
  await page.goto("/day/1");
  await expect(page).toHaveURL(/\/login\?next=%2Fday%2F1$/);
  await expect(loginHeading(page)).toBeVisible(SLOW);
  await expectNoHorizontalScroll(page, "/login");

  const api = await request.post("/api/attempts", { data: { attempts: [] }, headers: CLAIM });
  expect(api.status()).toBe(401);
  expect(await api.json()).toEqual({ error: "signed_out" });
  const page2 = await request.get("/settings", { maxRedirects: 0 });
  expect(page2.status()).toBe(307);
  expect(page2.headers().location).toMatch(/\/login\?next=%2Fsettings$/);
});

test("a wrong password says so in one message and keeps the name", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("ชื่อ").fill(E2E_OWNER.name);
  await page.getByLabel("รหัสผ่าน").fill("not-the-password-123");
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  // inside the form: Next adds its own role="alert" route announcer to every page
  await expect(page.locator("form").getByRole("alert")).toHaveText("ชื่อหรือรหัสผ่านไม่ถูกต้อง", SLOW);
  await expect(page.getByLabel("รหัสผ่าน")).toHaveValue("");
  await expect(page.getByLabel("ชื่อ")).toHaveValue(E2E_OWNER.name);
  await expect(page).toHaveURL(/\/login$/);
});

test("the right password goes back to the page that was asked for; signing out ends the session", async ({ page, context }) => {
  await page.goto("/practice");
  await expect(page).toHaveURL(/\/login\?next=%2Fpractice$/);
  await page.getByLabel("ชื่อ").fill(E2E_OWNER.name);
  await page.getByLabel("รหัสผ่าน").fill(E2E_OWNER.password);
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(page).toHaveURL(/\/practice$/, SLOW);
  await expect(page.getByRole("heading", { level: 1, name: "ฝึกเพิ่ม" })).toBeVisible(SLOW);

  const cookie = (await context.cookies()).find((c) => c.name === "ezh_session");
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");
  expect(cookie?.secure).toBe(false); // plain http on 127.0.0.1 (through tailscale serve it is Secure: src/lib/auth/cookie.test.ts)

  await page.goto("/settings");
  await expect(page.getByText(`เข้าสู่ระบบในชื่อ ${E2E_OWNER.name}`)).toBeVisible(SLOW);
  await expectNoHorizontalScroll(page, "/settings with the account card");
  await page.getByRole("button", { name: "ออกจากระบบ", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/, SLOW);
  await expect(loginHeading(page)).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "ezh_session")).toBeUndefined();

  // the old cookie value is dead on the server too, not just gone from this browser
  await context.addCookies([{ ...cookie!, expires: -1 }]);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings$/);
});
