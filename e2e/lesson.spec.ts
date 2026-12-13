// Plays day 1 end to end at 360px against the real app and database, using the real lesson file as the answer key.
//
// It needs a CLEAN learner state: it expects the home page to start at day 1 with streak 0. `make e2e` always starts from a
// fresh throwaway database (a production build in the stack ezh_e2e), on CI and locally.
// It must run BEFORE e2e/replay.spec.ts (alphabetical order with `workers: 1` gives that): the replay spec finishes
// day 1 through the API when it is not done yet, after which this spec's "วันที่ 1 / 365" start state is gone.
//
// It does not depend on audio: headless Chromium usually has no English voice, in which case the sound exercises
// show "ข้าม" and the test skips them; when audio does work it answers them instead.
import { expect, test } from "@playwright/test";
import { SLOW, done, expectNoHorizontalScroll, playToEnd } from "./helpers/day1";

test("a learner plays day 1 to the end, day 2 opens, day 3 stays locked", async ({ page }) => {
  test.setTimeout(240_000);

  // home: a fresh learner is on day 1
  await page.goto("/");
  await expectNoHorizontalScroll(page, "home");
  await expect(page.getByText("วันที่ 1 / 365")).toBeVisible();
  await page.getByRole("link", { name: "เริ่มบทเรียนวันที่ 1" }).click();
  await expect(page).toHaveURL(/\/day\/1$/, SLOW);

  await playToEnd(page, done(page));

  // completion: the server's answer (streak 1), not a local guess
  await expect(done(page)).toBeVisible(SLOW);
  await expect(page.getByText(/สตรีค 1 วัน/)).toBeVisible(SLOW);
  // the first completion of the day gives 5 points (docs/PROGRESS.md section 8)
  await expect(page.getByText("+5 แต้ม", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "ไปบทถัดไป" })).toHaveAttribute("href", "/day/2");
  // the short summary: day 1 teaches 5 words, a learner who started today is on plan; the list opens on request and the way
  // on is on screen without scrolling while it is closed
  await expect(page.getByRole("heading", { level: 2, name: "สรุปวันนี้" })).toBeVisible();
  await expect(page.getByText("คำที่เรียนแล้ว").locator("..")).toContainText("5 คำ");
  await expect(page.getByText("แผน 365 วัน").locator("..")).toContainText("ทันแผน");
  await expect(page.getByRole("link", { name: "ไปบทถัดไป" })).toBeInViewport();
  const newWords = page.getByRole("list", { name: "คำใหม่วันนี้" });
  await expect(newWords).toBeHidden();
  await page.getByText("คำใหม่วันนี้ (5)").click();
  await expect(newWords.getByRole("listitem")).toHaveCount(5);
  await expectNoHorizontalScroll(page, "completion");

  // the next-lesson link opens day 2's first step (no state carried over from day 1)
  await page.getByRole("link", { name: "ไปบทถัดไป" }).click();
  await expect(page).toHaveURL(/\/day\/2$/, SLOW);
  await expect(page.locator("main h2").first()).toContainText("ข้อ 1 /", SLOW);
  await expectNoHorizontalScroll(page, "day 2 first step");

  // home: day 1 was finished today, so the block says so and day 2 is the next lesson (a secondary button); streak 1
  // (a run that crosses midnight in the learner's zone between the lesson and here sees day 2 as today's lesson instead)
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2, name: "เจอกันพรุ่งนี้" })).toBeVisible(SLOW);
  await expect(page.getByRole("link", { name: "เริ่มบทเรียนวันที่ 2" })).toHaveAttribute("href", "/day/2");
  await expect(page.getByText("สตรีค", { exact: true }).locator("..")).toContainText("1 วัน");
  await expect(page.getByText("คำที่เรียนแล้ว", { exact: true }).locator(".."), "the same number as the lesson summary").toContainText("5 คำ");
  await expectNoHorizontalScroll(page, "home after day 1");

  // day 3 is locked until day 2 is done
  await page.goto("/day/3");
  await expect(page.getByRole("heading", { name: "ยังไม่ปลดล็อก" })).toBeVisible();
  await expect(page.getByRole("link", { name: /ไปบทเรียนวันที่ 2/ })).toHaveAttribute("href", "/day/2");
  await expectNoHorizontalScroll(page, "locked day");
});
