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

test("theme choice on /settings persists across a reload", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("radio", { name: "มืด" }).check({ force: true });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("radio", { name: "มืด" })).toBeChecked();
});

// PWA: the production build really serves the manifest and the generated icons (no binary files in the repo).
// The icons are also written to e2e-artifacts/pwa-icons/ (mounted from the checkout) so a person can look at them.
test("serves the web app manifest, every icon in it, and links them from the page head", async ({ page, request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.status()).toBe(200);
  const m = await res.json();
  expect(m).toMatchObject({ name: "English Zero to Hero", short_name: "EZH", display: "standalone", start_url: "/today", lang: "th" });
  expect(m.shortcuts.map((s: { url: string }) => s.url)).toEqual(["/today", "/review"]);
  expect(m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);

  await page.goto("/settings");
  const head = page.locator("head");
  await expect(head.locator('link[rel="manifest"]')).toHaveAttribute("href", /\/manifest\.webmanifest/);
  const apple = await head.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  const favicon = await head.locator('link[rel="icon"][type="image/png"]').first().getAttribute("href");
  await expect(head.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute("content", "default");

  const fs = await import("node:fs");
  fs.mkdirSync("e2e-artifacts/pwa-icons", { recursive: true });
  const urls: [string, string][] = [...m.icons.map((i: { src: string }) => [i.src, i.src.split("/").pop()]), [apple, "apple-touch-icon-180.png"], [favicon, "favicon-64.png"]];
  for (const [url, name] of urls) {
    expect(url).toBeTruthy();
    const icon = await request.get(url);
    expect(icon.status(), url).toBe(200);
    expect(icon.headers()["content-type"], url).toBe("image/png");
    const body = await icon.body();
    expect(body.length, url).toBeGreaterThan(500);
    expect(body.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    fs.writeFileSync(`e2e-artifacts/pwa-icons/${name}`, body);
  }
});

test("install guide is reachable from /settings at 360px", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("link", { name: "วิธีติดตั้งแอปลงหน้าจอโฮม" }).click();
  await expect(page).toHaveURL(/\/install$/);
  await expect(page.getByRole("heading", { level: 1, name: "ติดตั้งแอปลงหน้าจอโฮม" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "e2e-artifacts/pwa-icons/install-page-360.png", fullPage: true });
});
