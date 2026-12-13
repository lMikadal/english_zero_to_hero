// Points and the word jigsaw at 360px against the real app (docs/PROGRESS.md section 8): check in on the home page, open the
// rewards page from the home row, open one piece, a wrong guess, the right guess, then on to the next picture.
//
// Order: files run alphabetically with one worker (playwright.config.ts): home, lesson, nav, offline, record*, replay, review,
// rewards, zz-checkpoint. This file only adds a check-in, one jigsaw piece and one solved picture; it does not touch lessons,
// attempts, cards or the streak, so zz-checkpoint.spec.ts (which runs after it) is not affected. It cannot run twice on one
// database (the check-in is once a day and picture 1 stays solved): `make e2e` starts from a new database every time.
//
// Setup does not depend on the other specs: beforeAll finishes day 1 through the API unless lesson.spec.ts already did.
// Day 1 done = 5 points and picture 1 (cat, content/jigsaw/001-cat.json, fromDay 1) is the current picture; the check-in
// makes 6, enough for one piece (4). Picture 2 waits for day 3 (002-fish.json), which no spec before this one finishes.
import fs from "node:fs";
import path from "node:path";
import { expect, request, test, type Page } from "@playwright/test";
import { SLOW, ensureDayOneFinished, expectNoHorizontalScroll } from "./helpers/day1";

const baseURL = process.env.BASE_URL ?? "http://localhost:3000";
const API_TIMEOUT = 90_000;

const cat = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content/jigsaw/001-cat.json"), "utf8")) as { word: string; meaningTh: string };
const fish = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content/jigsaw/002-fish.json"), "utf8")) as { fromDay: number };

const balanceOf = async (page: Page) => Number((await page.getByRole("region", { name: "แต้มและเลเวล" }).getByTestId("balance").innerText()).match(/\d+/)?.[0]);

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const api = await request.newContext({ baseURL });
  try {
    await ensureDayOneFinished(api, API_TIMEOUT);
  } finally {
    await api.dispose();
  }
});

test("check in, open a piece, guess wrong, guess right, go on to the next picture", async ({ page }) => {
  test.setTimeout(180_000);

  // home: the check-in, then its quiet done state
  await page.goto("/");
  await page.getByRole("button", { name: "เช็คอินวันนี้ +1 แต้ม" }).click();
  await expect(page.getByText("เช็คอินวันนี้แล้ว")).toBeVisible(SLOW);
  await expect(page.getByRole("button", { name: "เช็คอินวันนี้ +1 แต้ม" })).toHaveCount(0);
  await expectNoHorizontalScroll(page, "home after check-in");

  // the row under the block leads to the rewards page
  const row = page.getByRole("link", { name: /แต้ม \d+.*เลเวล \d+.*จิ๊กซอว์/ });
  await expect(row).toBeVisible(SLOW);
  await row.click();
  await expect(page).toHaveURL(/\/rewards$/, SLOW);
  await expect(page.getByRole("heading", { level: 1, name: "จิ๊กซอว์คำศัพท์" })).toBeVisible(SLOW);
  await expect(page.getByRole("heading", { level: 2, name: "ภาพที่ 1" })).toBeVisible();
  await expectNoHorizontalScroll(page, "rewards");

  // the answer is not in the page before it is solved
  const html = await page.content();
  expect(html).not.toMatch(new RegExp(`\\b${cat.word}\\b`));
  expect(html).not.toContain(cat.meaningTh);

  // open the middle piece
  const before = await balanceOf(page);
  expect(before, "day 1 + the check-in give at least one piece").toBeGreaterThanOrEqual(4);
  await page.getByRole("button", { name: "เปิดชิ้นที่ 5 ราคา 4 แต้ม" }).click();
  await expect(page.getByRole("button", { name: /ชิ้นที่ 5/ })).toHaveCount(0, SLOW);
  await expect(page.getByRole("group", { name: /เปิดแล้ว 1 จาก 9 ชิ้น/ })).toBeVisible(SLOW);
  await expect.poll(() => balanceOf(page), SLOW).toBe(before - 4);

  // with a piece open, the document the server sends (HTML and the RSC payload in it) still has no answer
  const raw = await (await page.request.get("/rewards")).text();
  expect(raw).toContain("จิ๊กซอว์คำศัพท์");
  expect(raw).not.toMatch(new RegExp(`\\b${cat.word}\\b`));
  expect(raw).not.toContain(cat.meaningTh);

  // a wrong guess: a calm line, the text stays
  const box = page.getByRole("textbox", { name: "ภาพนี้คือคำว่าอะไร" });
  await box.fill("dog");
  await page.getByRole("button", { name: "ทาย" }).click();
  await expect(page.getByTestId("rewards-live")).toHaveText("ยังไม่ใช่ ลองคำอื่นได้ ทายผิดไม่เสียแต้ม", SLOW);
  await expect(box).toHaveValue("dog");

  // the right guess: the word and its Thai meaning, then the next picture
  await box.fill(cat.word);
  await page.getByRole("button", { name: "ทาย" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "ถูกต้อง" })).toBeFocused(SLOW);
  await expect(page.getByRole("region", { name: "ภาพที่ 1" }).getByText(cat.word, { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "ภาพที่ 1" }).getByText(cat.meaningTh, { exact: true })).toBeVisible();
  await expectNoHorizontalScroll(page, "rewards solved");
  await page.getByRole("button", { name: /^(ภาพถัดไป|ไปต่อ)$/ }).click();

  // picture 2's lesson is not done: the page says which day; picture 1 is in the gallery with its word
  await expect(page.getByText(`ภาพถัดไปจะมาเมื่อเรียนวันที่ ${fish.fromDay} จบ`)).toBeVisible(SLOW);
  await expect(page.getByRole("region", { name: "ภาพที่ทายถูกแล้ว" }).getByText(cat.word, { exact: true })).toBeVisible();

  // a reload keeps all of it (the server stored it)
  await page.reload();
  await expect(page.getByText(`ภาพถัดไปจะมาเมื่อเรียนวันที่ ${fish.fromDay} จบ`)).toBeVisible(SLOW);
  await expect(page.getByRole("region", { name: "ภาพที่ทายถูกแล้ว" }).getByText(cat.word, { exact: true })).toBeVisible();
});
