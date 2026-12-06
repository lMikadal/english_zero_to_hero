// "อัดเสียงของฉัน" when recording cannot start (see record.spec.ts for the working microphone): the plain test browser has
// no microphone, and a refusal is the browser's standard error. The block must explain in Thai and offer a retry.
import { expect, test } from "@playwright/test";

const SLOW = { timeout: 30_000 };
const WORD = "/words/v-ring";

test("no microphone (the plain test browser has none): a message in Thai and a retry button", async ({ page }, info) => {
  await page.goto(WORD);
  const block = page.getByRole("region", { name: "อัดเสียงของฉัน" });
  await block.getByRole("button", { name: "อัดเสียง" }).tap(SLOW);
  await expect(block.getByRole("status")).toContainText("ไม่พบไมโครโฟนในเครื่องนี้", SLOW);
  await expect(block.getByRole("button", { name: "ลองอีกครั้ง" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("word-no-mic.png"), fullPage: true });
});

test("microphone refused: how to allow it, and a retry button", async ({ page }, info) => {
  // Headless Chromium cannot show (or refuse) the real prompt, so the refusal itself is the browser's standard error.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await page.goto(WORD);
  const block = page.getByRole("region", { name: "อัดเสียงของฉัน" });
  await block.getByRole("button", { name: "อัดเสียง" }).tap(SLOW);
  await expect(block.getByRole("status")).toContainText("ยังไม่ได้อนุญาตให้ใช้ไมโครโฟน", SLOW);
  await expect(block.getByRole("button", { name: "ลองอีกครั้ง" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("word-denied.png"), fullPage: true });
});
