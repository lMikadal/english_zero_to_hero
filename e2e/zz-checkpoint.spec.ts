// The monthly checkpoint at 360px against the real app (docs/plans/checkpoint-plan.md, PR 8): a learner who has finished
// day 30 is held at checkpoint 1, sits it once (intro, every exercise with no right/wrong shown, a reload in the middle
// and "ทำต่อ", the result), and after that day 31 is open and the same day's second sitting is refused.
//
// WHY THE NAME STARTS WITH "zz-": files run alphabetically with one worker (playwright.config.ts), and this one must run
// LAST. Its beforeAll finishes days 1-30 for the ONE learner all the specs share, and the sitting then opens day 31. The
// other specs need a learner at the start of the course (lesson.spec.ts: "วันที่ 1 / 365", replay.spec.ts and review.spec.ts:
// day 1 is the only finished day), so nothing that expects that may ever run after this file. A new spec must sort before
// "zz-". It also cannot run twice on one database (the second time the checkpoint no longer blocks): `make e2e` starts
// from a new database every time, so that never happens there.
//
// Setup does not depend on the other specs having run: days already finished are simply reported as done by the API.
//
// No audio is needed: headless Chromium has no English voice, the sound exercises then show "ข้าม" and store nothing on the
// server (the device remembers them, so the resume after the reload must not ask them again); when a voice exists they are
// answered instead. Scores are NOT asserted (they depend on that; the integration tests cover them),
// only that the numbers of answered exercises on the result are the ones this test stored, and that every page agrees with
// the result screen about pass / not passed and the percentage.
import fs from "node:fs";
import path from "node:path";
import { expect, request, test, type APIRequestContext, type Page } from "@playwright/test";
import { counter, exercisesOf, expectStored, loadCheckpoint, playSitting, resultHeading, resumeNumber, watchAttempts } from "./helpers/checkpoint";
import { SLOW, expectNoHorizontalScroll, playStep, stepLabel, ROLEPLAY_TAP_GAP_MS } from "./helpers/day1";
import { CLAIM } from "./helpers/auth";

const baseURL = process.env.BASE_URL ?? "http://localhost:3000";
const API_TIMEOUT = 90_000;

const AFTER_DAY = 30;
const K = 1; // checkpoint after day 30 is "ครั้งที่ 1"
const NEXT_DAY = AFTER_DAY + 1;
const checkpoint = loadCheckpoint(AFTER_DAY);
const all = exercisesOf(checkpoint);
const TOTAL = all.length;
const SKILL_TH: Record<string, string> = { pronunciation: "ออกเสียง", listening: "ฟัง", speaking: "พูด", reading: "อ่าน", writing: "เขียน" };

const TITLE = `แบบทดสอบประจำเดือน ครั้งที่ ${K}`;
const RETAKE_LINE = "สอบอีกครั้งได้ตั้งแต่พรุ่งนี้";
const CHECKPOINT_URL = new RegExp(`/checkpoint/${AFTER_DAY}$`);

/** Reload after the first reading exercise: by then answers are stored whether or not the device has sound. */
const RELOAD_AFTER = "c030-read-01";
/** Answered wrongly on purpose (neither needs sound): one before the reload, one after it. */
const WRONG = new Set(["c030-read-01", "c030-write-07"]);

test.describe.configure({ mode: "serial" }); // one learner, one sitting: each test needs the one before it

const mainNav = (page: Page) => page.getByRole("navigation", { name: "เมนูหลัก" });
const startLesson = (page: Page) => page.getByRole("link", { name: /^เริ่มบทเรียนวันที่/ });
const startTest = (page: Page) => page.getByRole("button", { name: /^(เริ่มแบบทดสอบ|สอบอีกครั้ง|ทำต่อ)/ });
const badge = (page: Page) => page.getByText(/^(ผ่าน|ยังไม่ผ่าน)$/);
const total = (page: Page) => page.getByText(/^คะแนนรวม \d+%$/);

/** What the result screen showed, for the pages that must agree with it. */
let shown: { passed: boolean; percent: string } | null = null;
/** Exercise ids this test stored in the sitting. */
const answered = new Set<string>();

test.beforeAll(async () => {
  test.setTimeout(240_000);
  for (const id of [RELOAD_AFTER, ...WRONG]) expect(all.map((e) => e.id), `checkpoint-0${AFTER_DAY}.json has ${id}`).toContain(id);
  const api = await request.newContext({ baseURL });
  try {
    // Finish days 1-30 through the API the app uses (idempotent: a finished day answers with its stored state).
    let pending: number | null = null;
    for (let day = 1; day <= AFTER_DAY; day++) {
      const res = await api.post("/api/lessons/complete", { headers: CLAIM, data: { day, sessionId: crypto.randomUUID(), completedAt: new Date().toISOString() }, timeout: API_TIMEOUT });
      expect(res.status(), `POST /api/lessons/complete day ${day}`).toBe(200);
      pending = ((await res.json()) as { pendingCheckpoint: number | null }).pendingCheckpoint;
    }
    expect(pending, `finishing day ${AFTER_DAY} must leave checkpoint ${AFTER_DAY} pending. null = it was already sat: this spec needs a new database (make e2e gives one)`).toBe(AFTER_DAY);
  } finally {
    await api.dispose();
  }
});

test("a learner who finished day 30 is held at the checkpoint: home, /today, /day/31, /practice", async ({ page, request: api }) => {
  // home: the checkpoint card takes the place of the lesson card, with the one primary action
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2, name: TITLE })).toBeVisible(SLOW);
  await expect(page.getByRole("link", { name: "เริ่มแบบทดสอบ", exact: true })).toHaveAttribute("href", `/checkpoint/${AFTER_DAY}`);
  await expect(startLesson(page)).toHaveCount(0);
  await expect(page.getByText("วันนี้เรียนแล้ว ทำแบบทดสอบประจำเดือนต่อได้เลย")).toBeVisible();
  await expect(mainNav(page)).toBeVisible();
  await expectNoHorizontalScroll(page, "home while the checkpoint blocks");

  // /today is the checkpoint
  const today = await api.get("/today", { maxRedirects: 0 });
  expect(today.status(), "GET /today").toBe(307);
  expect(today.headers().location, "GET /today Location").toMatch(CHECKPOINT_URL);
  await page.goto("/today");
  await expect(page).toHaveURL(CHECKPOINT_URL, SLOW);
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible(SLOW);

  // day 31 says why it is closed and where to go; a later day sends to the checkpoint too
  await page.goto(`/day/${NEXT_DAY}`);
  await expect(page.getByRole("heading", { level: 1, name: "ทำแบบทดสอบประจำเดือนก่อน" })).toBeVisible(SLOW);
  await expect(page.getByRole("link", { name: "ไปทำแบบทดสอบ" })).toHaveAttribute("href", `/checkpoint/${AFTER_DAY}`);
  await expectNoHorizontalScroll(page, "day 31 while the checkpoint blocks");
  await page.goto(`/day/${NEXT_DAY + 1}`);
  await expect(page.getByRole("heading", { level: 1, name: "ยังไม่ปลดล็อก" })).toBeVisible(SLOW);
  await expect(page.getByRole("link", { name: "ไปทำแบบทดสอบ" })).toHaveAttribute("href", `/checkpoint/${AFTER_DAY}`);

  // the server holds day 31 back too, not only the pages
  const locked = await api.post("/api/lessons/complete", { headers: CLAIM, data: { day: NEXT_DAY, sessionId: crypto.randomUUID(), completedAt: new Date().toISOString() } });
  expect(locked.status(), "POST /api/lessons/complete day 31 before the checkpoint").toBe(409);
  expect(await locked.json()).toEqual({ error: "locked_day" });

  // /practice lists the checkpoint as not taken
  await page.goto("/practice");
  await expect(page.getByRole("heading", { level: 2, name: "แบบทดสอบประจำเดือน" })).toBeVisible(SLOW);
  const row = page.getByRole("list", { name: "แบบทดสอบประจำเดือน" }).getByRole("link");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(`ครั้งที่ ${K} · วันที่ 1–${AFTER_DAY}`);
  await expect(row).toContainText("ยังไม่ได้สอบ");
  await expect(row).toHaveAttribute("href", `/checkpoint/${AFTER_DAY}`);
  await expectNoHorizontalScroll(page, "practice with the checkpoint row");

  // only days 30, 60 ... are checkpoint pages
  expect((await page.goto("/checkpoint/45"))?.status(), "GET /checkpoint/45").toBe(404);
});

test("one sitting: intro, every exercise with no right or wrong shown, reload and resume, the result", async ({ page }) => {
  test.setTimeout(420_000);
  const watch = watchAttempts(page);

  // the intro, reached from the home page
  await page.goto("/");
  await page.getByRole("link", { name: "เริ่มแบบทดสอบ", exact: true }).click();
  await expect(page).toHaveURL(CHECKPOINT_URL, SLOW);
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible(SLOW);
  await expect(page.getByText(`บทเรียนวันที่ 1–${AFTER_DAY} · ${TOTAL} ข้อ · ประมาณ ${checkpoint.estimatedMinutes} นาที`)).toBeVisible();
  // What the server really sends for this page (src/lib/checkpoints/conceal.ts): the exercises are there (their spoken texts),
  // the answer-key fields are not. `answer` itself is not asserted: minimal_pair keeps it (the browser speaks that word).
  const wire = await (await page.request.get(page.url())).text();
  expect(wire, "the page carries the exercises").toMatch(/\\?"audioText\\?":/);
  for (const key of ["accept", "sampleAnswer", "keywords", "spellings", "strict", "statementOnly", "words"]) {
    expect(wire, `answer-key field "${key}" in the page`).not.toMatch(new RegExp(`\\\\?"${key}\\\\?":`));
  }
  await expect(page.getByRole("list", { name: "กติกา" }).getByRole("listitem")).toHaveCount(4);
  await expect(page.getByRole("list", { name: "ส่วนของแบบทดสอบ" }).getByRole("listitem")).toHaveCount(checkpoint.sections.length);
  await expect(mainNav(page)).toHaveCount(0);
  await expectNoHorizontalScroll(page, "checkpoint intro");
  const start = page.getByRole("button", { name: "เริ่มแบบทดสอบ", exact: true });
  await expect(start).toBeVisible();

  // first part: up to the reload point, one answer wrong on purpose
  await start.click();
  await expect(counter(page)).toHaveText(new RegExp(`ข้อ 1 / ${TOTAL}$`), SLOW);
  await expect(page.getByText("แบบทดสอบประจำเดือน", { exact: true })).toBeVisible(); // the pill above the step
  await expect(mainNav(page)).toHaveCount(0);
  const first = await playSitting(page, checkpoint, { wrong: WRONG, stopAfter: RELOAD_AFTER });
  for (const id of first.answered) answered.add(id);
  expect(first.answered, "the reading exercise before the reload was answered").toContain(RELOAD_AFTER);
  await expectStored(watch, first.answered, "before the reload");

  // reload: the sitting is still open, the button says where it goes on: after everything answered AND everything skipped
  // (a skipped exercise is on no server, the device remembers it), i.e. the exercise after the reload point
  const doneBeforeReload = new Set([...first.answered, ...first.skipped]);
  const resumeAt = resumeNumber(checkpoint, doneBeforeReload);
  expect(resumeAt, "the resume number is the exercise after the reload point").toBe(all.findIndex((e) => e.id === RELOAD_AFTER) + 2);
  await page.reload();
  const resumeLabel = `ทำต่อ (ข้อ ${resumeAt} / ${TOTAL})`;
  const resume = page.getByRole("button", { name: resumeLabel, exact: true });
  await expect(resume).toBeVisible(SLOW);
  await expect(page.getByRole("button", { name: "เริ่มแบบทดสอบ", exact: true })).toHaveCount(0);
  await expectNoHorizontalScroll(page, "checkpoint intro with a sitting left open");

  // second part: the player steps over what was answered or skipped before the reload (playSitting fails if one comes back)
  await resume.click();
  const second = await playSitting(page, checkpoint, { alreadyStored: doneBeforeReload, wrong: WRONG });
  for (const id of second.answered) {
    expect(answered.has(id), `${id} was asked a second time after the resume`).toBe(false);
    answered.add(id);
  }
  const skipped = [...first.skipped, ...second.skipped];
  expect(new Set(skipped).size, "no exercise was skipped twice").toBe(skipped.length);
  expect([...answered].filter((id) => WRONG.has(id)).sort(), "both wrong answers were given").toEqual([...WRONG].sort());
  // every exercise was either answered once or skipped for want of a voice; the run's log says which mode it was
  expect(answered.size + skipped.length, "answered + skipped").toBe(TOTAL);
  console.log(`checkpoint sitting: ${answered.size} of ${TOTAL} answered, ${skipped.length} skipped (no English voice on this device; ${first.skipped.length} of them before the reload); resume label after the reload: "${resumeLabel}"`);

  // the result: the server's answer
  await expect(resultHeading(page, K)).toBeVisible(SLOW);
  await expect(badge(page)).toBeVisible(SLOW);
  await expect(total(page)).toBeVisible();
  await expect(page.getByText(/^เกณฑ์ผ่าน \d+%$/)).toBeVisible();
  await expectStored(watch, [...answered], "at the result");

  // one row per skill; the counts are the answers THIS sitting stored, before and after the reload (one session)
  const rows = page.getByRole("list", { name: "คะแนนรายทักษะ" }).getByRole("listitem");
  await expect(rows).toHaveCount(checkpoint.sections.length);
  for (const [i, section] of checkpoint.sections.entries()) {
    const n = section.exercises.filter((e) => answered.has(e.id)).length;
    const t = section.exercises.length;
    await expect(rows.nth(i), `row of ${section.skill}`).toContainText(SKILL_TH[section.skill]);
    if (section.weight === 0) await expect(rows.nth(i), `row of ${section.skill}`).toContainText(`ประเมินตัวเอง พูดได้ ${n} จาก ${t} ข้อ · ไม่นับคะแนน`);
    else await expect(rows.nth(i), `row of ${section.skill}`).toContainText(new RegExp(`\\d+% · ตอบ ${n} จาก ${t} ข้อ`));
  }
  await expect(page.getByText(/^สตรีค \d+ วัน \(นานที่สุด \d+ วัน\)$/)).toBeVisible();
  await expect(page.getByText(RETAKE_LINE, { exact: true })).toBeVisible();
  await expect(startTest(page)).toHaveCount(0);
  await expect(mainNav(page)).toHaveCount(0);
  await expectNoHorizontalScroll(page, "checkpoint result");
  shown = { passed: (await badge(page).innerText()).trim() === "ผ่าน", percent: (await total(page).innerText()).match(/\d+/)![0] };

  // the way on: day 31 opens in the player
  const next = page.getByRole("link", { name: `ไปบทเรียนวันที่ ${NEXT_DAY}` });
  await expect(next).toHaveAttribute("href", `/day/${NEXT_DAY}`);
  await next.click();
  await expect(page).toHaveURL(new RegExp(`/day/${NEXT_DAY}$`), SLOW);
  await expect(page.locator("main h2").first()).toContainText("ข้อ 1 /", SLOW);
  await expectNoHorizontalScroll(page, "day 31 first step");
});

test("after the sitting: day 31 is today's lesson, the result is kept, a second sitting the same day is refused", async ({ page, request: api }) => {
  expect(shown, "the result screen of the sitting was read").not.toBeNull();
  const { passed, percent } = shown!;

  // home: back to a lesson block (day 30 was finished today, so it is the "done today" block with day 31 as the next
  // lesson; the start link is the same in both); the quiet checkpoint row only while it is not passed
  await page.goto("/");
  await expect(page.getByRole("link", { name: `เริ่มบทเรียนวันที่ ${NEXT_DAY}` })).toHaveAttribute("href", `/day/${NEXT_DAY}`, SLOW);
  await expect(page.getByRole("link", { name: "เริ่มแบบทดสอบ", exact: true })).toHaveCount(0);
  const quiet = page.getByRole("link", { name: new RegExp(`^แบบทดสอบครั้งที่ ${K} · `) });
  if (passed) await expect(quiet).toHaveCount(0);
  else {
    await expect(quiet).toHaveText(new RegExp(`^แบบทดสอบครั้งที่ ${K} · ยังไม่ผ่าน\\s*ดูผลและฝึกซ่อม$`));
    await expect(quiet).toHaveAttribute("href", `/checkpoint/${AFTER_DAY}`);
  }
  await expectNoHorizontalScroll(page, "home after the checkpoint");

  // /today is the lesson again
  await page.goto("/today");
  await expect(page).toHaveURL(new RegExp(`/day/${NEXT_DAY}$`), SLOW);

  // /practice: the row carries the same verdict and percentage as the result screen
  await page.goto("/practice");
  await expect(page.getByRole("heading", { level: 2, name: "แบบทดสอบประจำเดือน" })).toBeVisible(SLOW);
  const row = page.getByRole("list", { name: "แบบทดสอบประจำเดือน" }).getByRole("link");
  await expect(row).toContainText(`ครั้งที่ ${K} · วันที่ 1–${AFTER_DAY}`);
  await expect(row).toContainText(passed ? `ผ่าน · ดีที่สุด ${percent}%` : `ยังไม่ผ่าน · ล่าสุด ${percent}%`);
  await expectNoHorizontalScroll(page, "practice after the checkpoint");

  // the row opens the stored result: same numbers, no way to start again today
  const expectStoredResult = async (where: string) => {
    await expect(resultHeading(page, K), where).toBeVisible(SLOW);
    await expect(badge(page), where).toHaveText(passed ? "ผ่าน" : "ยังไม่ผ่าน");
    await expect(total(page), where).toHaveText(`คะแนนรวม ${percent}%`);
    await expect(page.getByRole("list", { name: "คะแนนรายทักษะ" }).getByRole("listitem"), where).toHaveCount(checkpoint.sections.length);
    await expect(page.getByText(RETAKE_LINE, { exact: true }), where).toBeVisible();
    await expect(startTest(page), where).toHaveCount(0);
    await expect(page.getByRole("link", { name: `ไปบทเรียนวันที่ ${NEXT_DAY}` }), where).toHaveAttribute("href", `/day/${NEXT_DAY}`);
  };
  await row.click();
  await expect(page).toHaveURL(CHECKPOINT_URL, SLOW);
  await expectStoredResult("the stored result on /checkpoint/30");
  await expectNoHorizontalScroll(page, "stored checkpoint result");

  // the server refuses a second sitting of the same day, even one that has an answer stored
  // (local-midnight edge: a run that crosses midnight in the learner's zone between the sitting and here gets 200, not 409)
  const sessionId = crypto.randomUUID();
  const reading = all.find((e) => e.id === RELOAD_AFTER)!;
  const attempt = {
    id: crypto.randomUUID(), exerciseId: reading.id, sessionId, source: "checkpoint", attemptNo: 1,
    answer: { kind: "choices", selected: (reading.questions as { answer: number }[]).map((q) => q.answer) },
    createdAt: new Date().toISOString(),
  };
  const sent = await api.post("/api/attempts", { headers: CLAIM, data: { attempts: [attempt] } });
  expect(sent.status(), "POST /api/attempts for a second sitting").toBe(200);
  expect(((await sent.json()) as { results: { status: string }[] }).results.map((r) => r.status), "the answer of the second sitting is stored").toEqual(["created"]);
  const again = await api.post("/api/checkpoints/complete", { headers: CLAIM, data: { afterDay: AFTER_DAY, sessionId, completedAt: new Date().toISOString() } });
  expect(again.status(), "POST /api/checkpoints/complete for a second sitting the same day").toBe(409);
  expect(await again.json()).toEqual({ error: "retake_tomorrow" });

  // and it changed nothing: the first result still stands, day 31 is still open
  await page.reload();
  await expectStoredResult("the stored result after the refused second sitting");
  await page.goto("/");
  await expect(page.getByRole("link", { name: `เริ่มบทเรียนวันที่ ${NEXT_DAY}` })).toBeVisible(SLOW);
});

// ---- spell_word (phase 3). It lives in this file because it needs a learner far into the course (day 161), and nothing may
// run after this file. The days in between are finished through the API the app uses; every checkpoint on the way is sat
// through the API too (one stored answer, then complete), exactly as the retake check above does.
const SPELL_DAY = 161;
const SPELL_ID = "d161-vocab-01";

async function sitCheckpointByApi(api: APIRequestContext, afterDay: number) {
  const reading = exercisesOf(loadCheckpoint(afterDay)).find((e) => e.type === "read_passage");
  if (!reading) throw new Error(`checkpoint ${afterDay} has no read_passage exercise to answer through the API`);
  const sessionId = crypto.randomUUID();
  const attempt = {
    id: crypto.randomUUID(), exerciseId: reading.id, sessionId, source: "checkpoint", attemptNo: 1,
    answer: { kind: "choices", selected: (reading.questions as { answer: number }[]).map((q) => q.answer) }, createdAt: new Date().toISOString(),
  };
  const sent = await api.post("/api/attempts", { headers: CLAIM, data: { attempts: [attempt] }, timeout: API_TIMEOUT });
  expect(sent.status(), `POST /api/attempts for checkpoint ${afterDay}`).toBe(200);
  const sat = await api.post("/api/checkpoints/complete", { headers: CLAIM, data: { afterDay, sessionId, completedAt: new Date().toISOString() }, timeout: API_TIMEOUT });
  expect(sat.status(), `POST /api/checkpoints/complete for checkpoint ${afterDay}`).toBe(200);
}

test("spell_word in a phase-3 lesson: a wrong spelling shows where it differs, comes back in the retry round, and is then spelled right", async ({ page, request: api }) => {
  test.setTimeout(420_000);
  const lesson = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content/lessons", `day-${SPELL_DAY}.json`), "utf8")) as {
    sections: { skill: string; exercises: { id: string; type: string; instruction: { th: string }; vocabId?: string; [k: string]: unknown }[] }[];
  };
  const listening = lesson.sections.find((s) => s.exercises.some((e) => e.id === SPELL_ID));
  expect(listening?.skill, `${SPELL_ID} is in the listening section of day ${SPELL_DAY}`).toBe("listening");
  const spell = listening!.exercises.find((e) => e.id === SPELL_ID)!;
  expect(spell.type).toBe("spell_word");
  const vocabDir = path.join(process.cwd(), "content/vocab");
  const words = (fs.readdirSync(vocabDir, { recursive: true }) as string[]).filter((f) => f.endsWith(".json"))
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(vocabDir, f), "utf8")) as { id: string; word: string; th: string }[]);
  const entry = words.find((w) => w.id === spell.vocabId);
  expect(entry, `${spell.vocabId} is in the vocabulary bank`).toBeDefined();
  const { word, th } = entry!;

  // finish days 31..161 (the sitting above opened day 31); a checkpoint that blocks the next day is sat through the API
  for (let day = NEXT_DAY; day <= SPELL_DAY; day++) {
    const res = await api.post("/api/lessons/complete", { headers: CLAIM, data: { day, sessionId: crypto.randomUUID(), completedAt: new Date().toISOString() }, timeout: API_TIMEOUT });
    expect(res.status(), `POST /api/lessons/complete day ${day}`).toBe(200);
    const pending = ((await res.json()) as { pendingCheckpoint: number | null }).pendingCheckpoint;
    if (pending !== null) await sitCheckpointByApi(api, pending);
  }

  // replay of the listening section of day 161: the other sound exercises are played (or skipped without a voice) on the way
  await page.goto(`/day/${SPELL_DAY}?skill=listening`);
  await expect(page.getByText("เล่นซ้ำ · ฟัง", { exact: true })).toBeVisible(SLOW);
  for (const ex of listening!.exercises) {
    if (ex.id === SPELL_ID) break;
    await expect(page.getByRole("heading", { level: 3 }).first(), `${ex.id}: instruction`).toHaveText(ex.instruction.th, SLOW);
    const before = await stepLabel(page).innerText();
    await playStep(page, ex);
    await expect.poll(async () => (await stepLabel(page).innerText()) !== before, SLOW).toBe(true);
  }

  // the spell_word step: never skipped. With a voice the play buttons, without one the hint (first letter + length).
  const box = page.getByRole("textbox", { name: "พิมพ์คำที่ได้ยิน" });
  const status = page.locator("#step-feedback");
  const hint = page.getByTestId("spelling-hint");
  await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(spell.instruction.th, SLOW);
  await expect(page.getByText(th, { exact: true })).toBeVisible();
  await expect(hint.or(page.getByRole("button", { name: "ฟัง", exact: true }).and(page.locator(":enabled")))).toBeVisible(SLOW);
  await expect(page.getByRole("button", { name: "ข้าม", exact: true })).toHaveCount(0);
  if (await hint.isVisible()) await expect(hint).toContainText(`${word.replace(/ /g, "").length} ตัวอักษร`);
  expect(await page.locator("main").innerText(), "the word is not on screen before it is spelled").not.toContain(word);
  await expect(page.getByRole("button", { name: "ตรวจคำตอบ" })).toBeDisabled();

  // wrong: one letter left out
  const wrong = word.slice(0, 5) + word.slice(6);
  await box.fill(wrong);
  await page.getByRole("button", { name: "ตรวจคำตอบ" }).click();
  await expect(status).toContainText("ยังไม่ถูก", SLOW);
  const diff = page.getByTestId("spelling-diff");
  await expect(diff).toContainText("คำที่ถูก");
  await expect(diff.locator("mark")).toHaveText([word[5]]);
  await expect(diff).toContainText("ดูตัวอักษรที่ 6");
  await expect(box).toHaveAttribute("aria-invalid", "true");
  await expectNoHorizontalScroll(page, "spell_word after a wrong spelling");
  await page.getByRole("button", { name: "ถัดไป" }).click();

  // the retry round brings it back, clean
  await expect(page.getByText("ทบทวนข้อที่ตอบผิด")).toBeVisible(SLOW);
  await expect(box).toHaveValue("");
  await expect(diff).toHaveCount(0);
  await box.fill(` ${word.toUpperCase()} `); // case and outer spaces do not matter
  await page.getByRole("button", { name: "ตรวจคำตอบ" }).click();
  await expect(status).toContainText("ถูกต้อง", SLOW);
  await expectNoHorizontalScroll(page, "spell_word after the right spelling");
  await page.getByRole("button", { name: "ถัดไป" }).click();

  // the replay ends; the server stored both tries (the session score counts the first one: wrong)
  await expect(page.getByRole("heading", { level: 1, name: "จบการเล่นซ้ำแล้ว" })).toBeVisible(SLOW);
  await expect(page.getByText(/^คะแนนรอบนี้ \d+%$/)).toBeVisible(SLOW);
});

// ---- use_in_sentence (phase 3). Same reason to live here as spell_word above, and it runs after it: that test left the
// learner with day 161 finished; this one finishes the days up to 172 the same way.
const SENTENCE_DAY = 172;
const SENTENCE_ID = "d172-write-06";

test("use_in_sentence in a phase-3 lesson: the requirements gate the check, the model sentences come before the self-rating, the sentence is stored unscored and is not retried", async ({ page, request: api }) => {
  test.setTimeout(300_000);
  type Item = { id: string; type: string; instruction: { th: string }; vocabId?: string; prompt?: string; samples?: { en: string; th: string }[]; [k: string]: unknown };
  const lesson = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content/lessons", `day-${SENTENCE_DAY}.json`), "utf8")) as { sections: { skill: string; exercises: Item[] }[] };
  const writing = lesson.sections.find((s) => s.exercises.some((e) => e.id === SENTENCE_ID));
  expect(writing?.skill, `${SENTENCE_ID} is in the writing section of day ${SENTENCE_DAY}`).toBe("writing");
  const item = writing!.exercises.find((e) => e.id === SENTENCE_ID)!;
  expect(item.type).toBe("use_in_sentence");
  expect(item.samples?.length, "the item gives its own model sentences").toBeGreaterThanOrEqual(1);
  const vocabDir = path.join(process.cwd(), "content/vocab");
  const entry = (fs.readdirSync(vocabDir, { recursive: true }) as string[]).filter((f) => f.endsWith(".json"))
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(vocabDir, f), "utf8")) as { id: string; word: string; th: string }[]).find((w) => w.id === item.vocabId);
  expect(entry, `${item.vocabId} is in the vocabulary bank`).toBeDefined();
  const { word, th } = entry!;

  for (let day = SPELL_DAY + 1; day <= SENTENCE_DAY; day++) {
    const res = await api.post("/api/lessons/complete", { headers: CLAIM, data: { day, sessionId: crypto.randomUUID(), completedAt: new Date().toISOString() }, timeout: API_TIMEOUT });
    expect(res.status(), `POST /api/lessons/complete day ${day}`).toBe(200);
    const pending = ((await res.json()) as { pendingCheckpoint: number | null }).pendingCheckpoint;
    if (pending !== null) await sitCheckpointByApi(api, pending);
  }

  // what the page sends for this exercise, and what the server answers
  const sent: { answer: unknown; result?: Record<string, unknown> }[] = [];
  page.on("response", (response) => {
    const request = response.request();
    if (request.method() !== "POST" || new URL(response.url()).pathname !== "/api/attempts") return;
    void (async () => {
      const attempts = (request.postDataJSON() as { attempts: { id: string; exerciseId: string; answer: unknown }[] }).attempts;
      const results = response.status() === 200 ? ((await response.json()) as { results: ({ id: string } & Record<string, unknown>)[] }).results : [];
      for (const a of attempts) if (a.exerciseId === SENTENCE_ID) sent.push({ answer: a.answer, result: results.find((r) => r.id === a.id) ?? { httpStatus: response.status() } });
    })().catch(() => {});
  });

  await page.goto(`/day/${SENTENCE_DAY}?skill=writing`);
  await expect(page.getByText("เล่นซ้ำ · เขียน", { exact: true })).toBeVisible(SLOW);
  for (const ex of writing!.exercises) {
    if (ex.id === SENTENCE_ID) break;
    await expect(page.getByRole("heading", { level: 3 }).first(), `${ex.id}: instruction`).toHaveText(ex.instruction.th, SLOW);
    const before = await stepLabel(page).innerText();
    await playStep(page, ex);
    await expect.poll(async () => (await stepLabel(page).innerText()) !== before, SLOW).toBe(true);
  }

  // before typing: the word, its Thai meaning, the Thai prompt, both requirements open, the check disabled, no model sentence yet
  const box = page.getByRole("textbox", { name: "เขียนประโยคของคุณ" });
  const needs = page.getByRole("list", { name: "สิ่งที่ประโยคต้องมี" }).getByRole("listitem");
  const samples = page.getByRole("list", { name: "ตัวอย่างประโยค" });
  const check = page.getByRole("button", { name: "ตรวจคำตอบ" });
  await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(item.instruction.th, SLOW);
  // the word card comes first; the prompt below it may name the word again ("ใช้ coach เป็นคำนาม")
  await expect(page.getByText(word, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(th, { exact: true })).toBeVisible();
  await expect(page.getByTestId("sentence-prompt")).toHaveText(item.prompt!);
  await expect(needs).toHaveCount(2);
  await expect(needs.nth(0)).toHaveAttribute("data-met", "false");
  await expect(needs.nth(1)).toHaveAttribute("data-met", "false");
  await expect(check).toBeDisabled();
  await expect(samples).toHaveCount(0);
  // the learner's own spelling is what gets stored: the keyboard must not fix it
  await expect(box).toHaveAttribute("spellcheck", "false");
  await expect(box).toHaveAttribute("autocorrect", "off");
  await expect(box).toHaveAttribute("autocapitalize", "none");

  // three words without the word: the check stays shut
  await box.fill("I like sport.");
  await expect(needs.nth(0)).toHaveAttribute("data-met", "false");
  await expect(needs.nth(1)).toHaveAttribute("data-met", "true");
  await expect(check).toBeDisabled();
  await expectNoHorizontalScroll(page, "use_in_sentence with a requirement not met");

  // a sentence with the word, typed the learner's way (no capitals): model sentences first, then the two ratings
  const mine = `my ${word} has worked hard since march.`;
  await box.fill(mine);
  await expect(needs.nth(0)).toHaveAttribute("data-met", "true");
  await expect(check).toBeEnabled();
  expect(sent, "nothing is sent before the learner rates").toEqual([]);
  await check.click();
  await expect(samples.getByRole("listitem")).toHaveCount(item.samples!.length, SLOW);
  // the check button is gone: focus is on the model sentences, not on <body> (a screen reader then reads what appeared)
  await expect(page.getByRole("group", { name: "ตัวอย่างประโยค" })).toBeFocused();
  for (const s of item.samples!) {
    await expect(samples).toContainText(s.en);
    await expect(samples).toContainText(s.th);
  }
  const ok = page.getByRole("button", { name: "เขียนได้", exact: true });
  await expect(ok).toBeVisible();
  await expect(page.getByRole("button", { name: "ยังไม่มั่นใจ", exact: true })).toBeVisible();
  const samplesBox = await samples.boundingBox();
  const okBox = await ok.boundingBox();
  expect(samplesBox!.y + samplesBox!.height, "the model sentences are above the rating buttons").toBeLessThanOrEqual(okBox!.y);
  await expect(box).toHaveValue(mine);
  await expectNoHorizontalScroll(page, "use_in_sentence with the model sentences");
  // the page itself brought the rating buttons above the action bar (read without Playwright scrolling to them)
  await expect.poll(() => ok.evaluate((b) => {
    const r = b.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.bottom - 3);
    return r.bottom <= window.innerHeight && at !== null && (at === b || b.contains(at));
  }), { ...SLOW, message: "the rating buttons are on screen and not covered, without scrolling by hand" }).toBe(true);

  await ok.click();
  await expect(page.locator("#step-feedback")).toContainText("บันทึกแล้ว", SLOW);
  await expect.poll(() => sent.length, SLOW).toBe(1);
  expect(sent[0].answer).toEqual({ kind: "self", rating: "ok", text: mine });
  expect(sent[0].result).toMatchObject({ status: "created", correct: true, score: null });
  await page.getByRole("button", { name: "ถัดไป" }).click();

  // self-rated: no retry round, the replay ends
  await expect(page.getByRole("heading", { level: 1, name: "จบการเล่นซ้ำแล้ว" })).toBeVisible(SLOW);
  await expect(page.getByText("ทบทวนข้อที่ตอบผิด")).toHaveCount(0);
});

// ---- roleplay (phase 3). Same reason to live here as the two above, and it runs after them: that test left the learner
// with day 172 finished; this one finishes day 173.
const ROLEPLAY_DAY = 173;
const ROLEPLAY_ID = "d173-speak-03";

test("roleplay in a phase-3 lesson: a scripted conversation on one page, a sample after each answer, the goals self-rated, ONE attempt stored unscored and not retried", async ({ page, request: api }) => {
  test.setTimeout(300_000);
  type Turn = { partner: { en: string; th?: string }; sample: { en: string; th: string }; hint?: { th: string } };
  type Item = { id: string; type: string; instruction: { th: string }; scenario?: { en: string; th: string }; goals?: { en: string; th: string }[]; turns?: Turn[]; [k: string]: unknown };
  const lesson = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content/lessons", `day-${ROLEPLAY_DAY}.json`), "utf8")) as { sections: { skill: string; exercises: Item[] }[] };
  const speaking = lesson.sections.find((s) => s.exercises.some((e) => e.id === ROLEPLAY_ID));
  expect(speaking?.skill, `${ROLEPLAY_ID} is in the speaking section of day ${ROLEPLAY_DAY}`).toBe("speaking");
  const item = speaking!.exercises.find((e) => e.id === ROLEPLAY_ID)!;
  expect(item.type).toBe("roleplay");
  const turns = item.turns!;
  const goals = item.goals!;
  expect(turns.length, "this test plays three turns: aloud, typed, aloud").toBe(3);
  expect(goals.length).toBe(3);

  for (let day = SENTENCE_DAY + 1; day <= ROLEPLAY_DAY; day++) {
    const res = await api.post("/api/lessons/complete", { headers: CLAIM, data: { day, sessionId: crypto.randomUUID(), completedAt: new Date().toISOString() }, timeout: API_TIMEOUT });
    expect(res.status(), `POST /api/lessons/complete day ${day}`).toBe(200);
    const pending = ((await res.json()) as { pendingCheckpoint: number | null }).pendingCheckpoint;
    if (pending !== null) await sitCheckpointByApi(api, pending);
  }

  // what the page sends for this exercise, and what the server answers
  const sent: { answer: unknown; result?: Record<string, unknown> }[] = [];
  page.on("response", (response) => {
    const request = response.request();
    if (request.method() !== "POST" || new URL(response.url()).pathname !== "/api/attempts") return;
    void (async () => {
      const attempts = (request.postDataJSON() as { attempts: { id: string; exerciseId: string; answer: unknown }[] }).attempts;
      const results = response.status() === 200 ? ((await response.json()) as { results: ({ id: string } & Record<string, unknown>)[] }).results : [];
      for (const a of attempts) if (a.exerciseId === ROLEPLAY_ID) sent.push({ answer: a.answer, result: results.find((r) => r.id === a.id) ?? { httpStatus: response.status() } });
    })().catch(() => {});
  });

  await page.goto(`/day/${ROLEPLAY_DAY}?skill=speaking`);
  await expect(page.getByText("เล่นซ้ำ · พูด", { exact: true })).toBeVisible(SLOW);
  for (const ex of speaking!.exercises) {
    if (ex.id === ROLEPLAY_ID) break;
    await expect(page.getByRole("heading", { level: 3 }).first(), `${ex.id}: instruction`).toHaveText(ex.instruction.th, SLOW);
    const before = await stepLabel(page).innerText();
    await playStep(page, ex);
    await expect.poll(async () => (await stepLabel(page).innerText()) !== before, SLOW).toBe(true);
  }

  // Every English line is looked up inside its own part of the page (the conversation list, one reply group, the goals):
  // the same words come back in a partner line, a sample and what the learner types.
  const talk = page.getByRole("list", { name: "บทสนทนา" });
  const line = (i: number) => talk.getByRole("listitem").nth(i);
  const reply = (n: number) => page.getByRole("group", { name: `คำตอบของคุณ ตาที่ ${n}`, exact: true });
  const said = page.getByRole("button", { name: "พูดแล้ว", exact: true });
  const typeInstead = page.getByRole("button", { name: "พิมพ์แทน", exact: true });
  const checklist = page.getByRole("group", { name: "ทำได้ตามเป้าหมายไหม" });
  const save = page.getByRole("button", { name: "บันทึกผล", exact: true });
  /** On screen and not under the sticky action bar, read without Playwright scrolling to it. */
  const reachable = (target: typeof said, message: string) => expect.poll(() => target.evaluate((b) => {
    const r = b.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.bottom - 3);
    return r.top >= 0 && r.bottom <= window.innerHeight && at !== null && (at === b || b.contains(at));
  }), { ...SLOW, message }).toBe(true);

  // the start: the scenario, the partner's first line with its hint, nothing of the later turns
  await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(item.instruction.th, SLOW);
  await expect(page.getByText(item.scenario!.th, { exact: true })).toBeVisible();
  await expect(talk.getByRole("listitem")).toHaveCount(1);
  await expect(line(0)).toContainText(turns[0].partner.en);
  await expect(page.getByText(turns[0].hint!.th, { exact: true })).toBeVisible();
  await expect(page.getByText("ตาที่ 1 / 3", { exact: true })).toBeVisible();
  await expect(reply(1)).toHaveCount(0);
  await expect(checklist).toHaveCount(0);
  await expectNoHorizontalScroll(page, "roleplay at the start");

  // turn 1, aloud: the sample appears with focus on it, the partner's next line follows, and the two buttons are reachable
  // a double tap: the second tap finds the buttons of turn 2 under it and must answer nothing
  // (focus is asserted on turns 2 and 3: here the second tap itself puts focus on the button it lands on)
  await said.dblclick();
  await expect(reply(1)).toBeVisible(SLOW);
  await expect(reply(1)).toContainText("(พูดตอบแล้ว)");
  await expect(reply(1)).toContainText(turns[0].sample.en);
  await expect(reply(1)).toContainText(turns[0].sample.th);
  await expect(talk.getByRole("listitem")).toHaveCount(2);
  await expect(line(1)).toContainText(turns[1].partner.en);
  await expect(page.getByText("ตาที่ 2 / 3", { exact: true })).toBeVisible();
  await reachable(said, "after turn 1 the two buttons are on screen and not covered, without scrolling by hand");

  await expect(reply(2)).toHaveCount(0);
  await page.waitForTimeout(ROLEPLAY_TAP_GAP_MS);

  // "พิมพ์แทน" is not a one-way door: ย้อนกลับ throws the draft away and brings the two buttons back, focus on พูดแล้ว
  await typeInstead.click();
  const box = page.getByRole("textbox", { name: "พิมพ์คำตอบของคุณ" });
  await box.fill("i lik");
  await page.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
  await expect(box).toHaveCount(0);
  await expect(said).toBeFocused();
  await expect(reply(2)).toHaveCount(0);
  await page.waitForTimeout(ROLEPLAY_TAP_GAP_MS);

  // turn 2, typed the learner's way (no capitals, no full stop): the keyboard must not fix it
  await typeInstead.click();
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("");
  await expect(page.getByRole("button", { name: "ย้อนกลับ", exact: true })).toBeVisible();
  await expect(box).toHaveAttribute("spellcheck", "false");
  await expect(box).toHaveAttribute("autocorrect", "off");
  await expect(box).toHaveAttribute("autocapitalize", "none");
  const send = page.getByRole("button", { name: "ส่ง", exact: true });
  await expect(send).toBeDisabled();
  const mine = "i like football <b>too</b>";
  await box.fill(mine);
  await expectNoHorizontalScroll(page, "roleplay while typing");
  await send.click();
  await expect(reply(2)).toBeFocused(SLOW);
  await expect(reply(2).getByText(mine, { exact: true })).toBeVisible(); // shown as text: the tags are characters
  await expect(reply(2).locator("b")).toHaveCount(0);
  await expect(reply(2)).toContainText(turns[1].sample.en);
  await expect(line(2)).toContainText(turns[2].partner.en);
  await reachable(said, "after turn 2 the two buttons are on screen and not covered");
  await page.waitForTimeout(ROLEPLAY_TAP_GAP_MS);

  // turn 3, aloud: the conversation is over, the goals checklist and the save button are reachable; nothing was sent so far
  await said.click();
  await expect(reply(3)).toBeFocused(SLOW);
  await expect(reply(3)).toContainText(turns[2].sample.en);
  await expect(said).toHaveCount(0);
  const ticks = checklist.getByRole("checkbox");
  await expect(ticks).toHaveCount(goals.length);
  for (const g of goals) await expect(checklist).toContainText(g.th);
  await reachable(save, "after the last turn the save button is on screen and not covered");
  expect(sent, "nothing is sent before the learner saves").toEqual([]);
  await ticks.nth(0).check();
  await ticks.nth(2).check();
  await expectNoHorizontalScroll(page, "roleplay with the goals checklist");

  await save.click();
  await expect(page.locator("#step-feedback")).toContainText("บันทึกแล้ว", SLOW);
  await expect.poll(() => sent.length, SLOW).toBe(1);
  expect(sent[0].answer).toEqual({ kind: "roleplay", turns: [{ mode: "spoken" }, { mode: "typed", text: mine }, { mode: "spoken" }], goals: [true, false, true] });
  expect(sent[0].result).toMatchObject({ status: "created", correct: false, score: null });
  await expect(ticks.nth(0)).toBeDisabled();
  await page.getByRole("button", { name: "ถัดไป" }).click();

  // self-rated: no retry round although a goal was left unticked; the replay ends, and only one attempt was ever sent
  await expect(page.getByRole("heading", { level: 1, name: "จบการเล่นซ้ำแล้ว" })).toBeVisible(SLOW);
  await expect(page.getByText("ทบทวนข้อที่ตอบผิด")).toHaveCount(0);
  expect(sent).toHaveLength(1);
});
