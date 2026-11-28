import { expect, test } from "@playwright/test";

test("home page loads at 360px with the app name and no horizontal scroll", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: "English Zero to Hero" })).toBeVisible();

  expect(page.viewportSize()?.width).toBe(360);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

// The E2E stack is a trial stack (project ezh_e2e): the marker must be there, name the stack, block no tap and add no scroll.
// On the real app (project ezh_prod, APP_STACK=real) the element does not exist at all.
test("the trial marker is on every kind of page, names the stack and takes no taps", async ({ page }) => {
  for (const url of ["/", "/practice", "/settings", "/day/1"]) {
    await page.goto(url);
    const marker = page.getByTestId("trial-marker");
    await expect(marker, url).toBeVisible();
    await expect(marker, url).toHaveText("แอปทดลอง (e2e) · ข้อมูลไม่ใช่ของจริง");
    await expect(marker, url).toHaveCSS("pointer-events", "none");
    const box = await marker.boundingBox();
    expect(box!.y, `${url}: at the very top`).toBe(0);
    expect(box!.height, `${url}: thin`).toBeLessThanOrEqual(20);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${url}: no horizontal scroll`).toBeLessThanOrEqual(0);
  }
});

test("theme choice on /settings persists across a reload", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("radio", { name: "มืด" }).check({ force: true });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("radio", { name: "มืด" })).toBeChecked();
});
