// "อัดเสียงของฉัน" (Record & Compare) with a real MediaRecorder: Chromium's fake microphone stands in for the device.
// Runs on the word page, which needs no lesson state. Checks what jsdom fakes cannot: a real recording is produced and
// plays, the microphone is released when recording stops, and a refused permission leaves a message and a retry button.
import { expect, test, type Page } from "@playwright/test";

const SLOW = { timeout: 30_000 };
const WORD = "/words/v-ring";

// Chromium's fake microphone, granted without a prompt (headless Chromium answers "Not supported" without the second flag).
const FAKE_MIC = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];
// A launch option belongs to the whole file (one browser per worker): the cases without a microphone are in record-no-mic.spec.ts.
test.use({ launchOptions: { args: FAKE_MIC } });

/** Counts live microphone tracks and audio elements that are playing, from inside the page. */
async function watchMedia(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __tracks: MediaStreamTrack[]; __played: number };
    w.__tracks = [];
    w.__played = 0;
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const stream = await original(c);
      w.__tracks.push(...stream.getTracks());
      return stream;
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.src.startsWith("blob:")) w.__played += 1;
      return play.call(this);
    };
  });
}
const liveTracks = (page: Page) =>
  page.evaluate(() => (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.filter((t) => t.readyState === "live").length);

test.describe("microphone allowed", () => {

  test("record, stop, listen to my voice, record again; the microphone is released each time", async ({ page }, info) => {
    await watchMedia(page);
    await page.goto(WORD);
    const block = page.getByRole("region", { name: "อัดเสียงของฉัน" });
    await expect(block).toBeVisible(SLOW);
    await expect(block.getByText("เสียงที่อัดอยู่ในเครื่องนี้เท่านั้น ไม่ถูกบันทึก")).toBeVisible();
    await page.screenshot({ path: info.outputPath("word-idle.png"), fullPage: true });

    await block.getByRole("button", { name: "อัดเสียง" }).tap();
    await expect(block.getByRole("status")).toHaveText("กำลังอัดเสียง", SLOW);
    await expect(block.getByRole("timer")).toContainText("0:01 / 0:30", SLOW);
    expect(await liveTracks(page)).toBe(1);
    await page.screenshot({ path: info.outputPath("word-recording.png"), fullPage: true });

    await block.getByRole("button", { name: "หยุด" }).tap();
    await expect(block.getByRole("button", { name: "ฟังเสียงของฉัน" })).toBeVisible(SLOW);
    // the test browser has no speech voice, so the page has no original to alternate with and the line is the short one
    await expect(block.getByRole("status")).toHaveText(/^อัดแล้ว/);
    expect(await liveTracks(page), "microphone released after stop").toBe(0);
    await page.screenshot({ path: info.outputPath("word-recorded.png"), fullPage: true });

    await block.getByRole("button", { name: "ฟังเสียงของฉัน" }).tap();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __played: number }).__played)).toBe(1);
    // A recording of about a second ends by itself and the button returns.
    await expect(block.getByRole("button", { name: "ฟังเสียงของฉัน" })).toBeVisible(SLOW);

    await block.getByRole("button", { name: "อัดใหม่" }).tap();
    await expect(block.getByRole("status")).toHaveText("กำลังอัดเสียง", SLOW);
    await block.getByRole("button", { name: "หยุด" }).tap();
    await expect(block.getByRole("button", { name: "ฟังเสียงของฉัน" })).toBeVisible(SLOW);
    expect(await liveTracks(page), "microphone released after the second take").toBe(0);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "horizontal scroll").toBeLessThanOrEqual(0);
    for (const button of await block.getByRole("button").all()) {
      const box = await button.boundingBox();
      expect(box?.height, "touch height").toBeGreaterThanOrEqual(44);
    }
  });

  test("leaving the page while recording releases the microphone", async ({ page }) => {
    await watchMedia(page);
    await page.goto(WORD);
    const block = page.getByRole("region", { name: "อัดเสียงของฉัน" });
    await block.getByRole("button", { name: "อัดเสียง" }).tap(SLOW);
    await expect(block.getByRole("status")).toHaveText("กำลังอัดเสียง", SLOW);
    await page.getByRole("link", { name: /คลังคำ/ }).first().tap();
    await expect(page).toHaveURL(/\/words(\?.*)?$/, SLOW);
    expect(await liveTracks(page), "microphone released after leaving the page").toBe(0);
  });
});
