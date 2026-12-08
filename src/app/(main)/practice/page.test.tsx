import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readLesson } from "@/lib/answers/test-content";
import Page from "./page";

const listDoneDays = vi.hoisted(() => vi.fn());
const getReviewSummary = vi.hoisted(() => vi.fn());
const getCheckpointOverview = vi.hoisted(() => vi.fn());
vi.mock("@/db/queries/checkpoints", () => ({ getCheckpointOverview }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/db/queries/practice", () => ({ listDoneDays }));
vi.mock("@/lib/srs/cards", () => ({ getReviewSummary }));
const getBonusOverview = vi.hoisted(() => vi.fn());
vi.mock("@/lib/bonus/server", () => ({ getBonusOverview }));
const getWeakPointsSummary = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/drill-session", () => ({ getWeakPointsSummary }));
const getPracticeSetOverview = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/practice-set", () => ({ getPracticeSetOverview }));
const lessons = vi.hoisted(() => ({ throwFor: new Set<number>(), missing: new Set<number>(), override: null as null | ((l: import("@/lib/content/schema").Lesson) => import("@/lib/content/schema").Lesson) }));
vi.mock("@/lib/content/repo", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/content/repo")>();
  return { ...real, getLesson: (day: number) => { if (lessons.throwFor.has(day)) throw new Error("bad file"); if (lessons.missing.has(day)) return null; const l = real.getLesson(day); return l && lessons.override ? lessons.override(l) : l; } };
});

const SET_OVERVIEW = { counts: { pronunciation: 6, listening: 12, speaking: 2, reading: 3, writing: 9 }, laterToday: false };
const done = (day: number, score: number | null) => ({ day, score, completedAt: new Date("2026-11-25T10:00:00Z") });
const show = async () => render(await Page());
const rows = () => within(screen.getByRole("list")).getAllByRole("listitem");

describe("practice page", () => {
  beforeEach(() => {
    lessons.throwFor.clear();
    lessons.missing.clear();
    lessons.override = null;
    listDoneDays.mockResolvedValue([done(2, 0.8), done(1, 0.949)]); // shown rounded down: 94%
    getReviewSummary.mockReset();
    getReviewSummary.mockResolvedValue({ due: 12, withCard: 6 });
    getCheckpointOverview.mockReset();
    getCheckpointOverview.mockResolvedValue([]);
    getBonusOverview.mockReset();
    getBonusOverview.mockResolvedValue(null); // the bonus card is tested on its own (BonusDecksCard.test.tsx)
    getWeakPointsSummary.mockReset();
    getWeakPointsSummary.mockResolvedValue({ today: "2026-11-25", points: [], fixed: [] }); // the card is tested in WeakPointList.test.tsx
    getPracticeSetOverview.mockReset();
    getPracticeSetOverview.mockResolvedValue(SET_OVERVIEW);
  });

  it("keeps Thai out of lang=en and every Latin text under lang=en", async () => {
    getCheckpointOverview.mockResolvedValue([{ afterDay: 30, best: 0.82, passed: true, sittings: 1, unlocked: true }]);
    const { container } = await show();
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });

  it("has the h1, a short true rule line and the h2", async () => {
    await show();
    expect(screen.getByRole("heading", { level: 1, name: "ฝึกเพิ่ม" })).toBeInTheDocument();
    const rule = screen.getByText(/เล่นทั้งบทจนจบและตอบอย่างน้อยหนึ่งข้อ นับสตรีค/);
    expect(rule).toHaveTextContent("เล่นทีละทักษะไม่นับ");
    expect(rule).toHaveTextContent("คะแนนเดิมของบทไม่เปลี่ยน");
    expect(screen.getByRole("heading", { level: 2, name: "เล่นบทที่เรียนแล้วซ้ำ" })).toBeInTheDocument();
  });

  it("lists finished days in the order the query gives (newest first) with day, titles and original score", async () => {
    await show();
    const [first, second] = rows();
    expect(first).toHaveTextContent("วันที่ 2");
    expect(first).toHaveTextContent("คะแนน 80%");
    expect(second).toHaveTextContent("วันที่ 1");
    expect(second).toHaveTextContent("คะแนน 94%");
    const lesson = readLesson(1);
    expect(within(second).getByText(lesson.title.en)).toHaveAttribute("lang", "en");
    const th = within(second).getByText((_, el) => el?.tagName === "SPAN" && !el.hasAttribute("lang") && el.textContent === lesson.title.th);
    expect(th.closest("[lang]")).toBeNull(); // Thai, with any IPA inside marked on its own (MixedText)
  });

  it("each row is a details with a summary; expanded it links the whole lesson and each skill of the lesson", async () => {
    await show();
    const row = rows()[1]; // day 1
    expect(row.querySelector("details > summary")).not.toBeNull();
    expect(within(row).getByRole("link", { name: "เล่นทั้งบท วันที่ 1" })).toHaveAttribute("href", "/day/1");
    const skills = [["ออกเสียง", "pronunciation"], ["ฟัง", "listening"], ["พูด", "speaking"], ["อ่าน", "reading"], ["เขียน", "writing"]];
    for (const [label, skill] of skills) {
      expect(within(row).getByRole("link", { name: new RegExp(`^${label}`) })).toHaveAttribute("href", `/day/1?skill=${skill}`);
    }
    expect(within(row).getAllByRole("link")).toHaveLength(6);
    expect(within(row).getByRole("link", { name: /^ฟัง/ })).toHaveTextContent("2 ข้อ");
  });

  it("gives every link sr-only day context in its accessible name while the visible text stays the same", async () => {
    await show();
    const row = rows()[1]; // day 1
    const whole = within(row).getByRole("link", { name: "เล่นทั้งบท วันที่ 1" });
    expect(whole.querySelector(".sr-only")).toHaveTextContent("วันที่ 1");
    expect(within(row).getByRole("link", { name: "ฟัง · 2 ข้อ วันที่ 1" })).toHaveAttribute("href", "/day/1?skill=listening");
    // every link of every row names its day
    for (const [i, day] of [2, 1].entries()) {
      for (const a of within(rows()[i]).getAllByRole("link")) expect(a).toHaveAccessibleName(new RegExp(`วันที่ ${day}$`));
    }
  });

  it("shows a decorative chevron on each expandable row that turns when open", async () => {
    await show();
    for (const row of rows()) {
      const chevron = row.querySelector("summary [data-chevron]");
      expect(chevron).not.toBeNull();
      expect(chevron).toHaveAttribute("aria-hidden", "true");
      expect(chevron!.getAttribute("class")).toMatch(/group-open:rotate-/);
    }
  });

  // jsdom has no layout, so this only checks the wrapping classes are on the title containers; it cannot prove the
  // text really wraps at 360px (that needs a real browser, see docs/PLAN.md).
  it("lets a long unbroken English title and a long Thai title wrap instead of overflowing", async () => {
    const long = "Supercalifragilistic".repeat(3).slice(0, 60); // one 60-character word
    expect(long).toHaveLength(60);
    lessons.override = (l) => ({ ...l, title: { en: long, th: "บทเรียนที่มีชื่อภาษาไทยยาวมากๆ ".repeat(4).trim() } });
    listDoneDays.mockResolvedValue([done(1, 0.5)]);
    await show();
    const en = screen.getByText(long);
    const th = screen.getByText(/บทเรียนที่มีชื่อภาษาไทยยาวมาก/);
    for (const el of [en, th]) expect(el.className).toMatch(/\bbreak-words\b/);
    const summary = rows()[0].querySelector("summary")!;
    expect(en.parentElement!.className).toMatch(/\bmin-w-0\b/); // the flex child holding the titles may shrink
    expect(summary.className).toMatch(/\bitems-center\b/);
  });

  it("shows no score text when the score is null", async () => {
    listDoneDays.mockResolvedValue([done(1, null)]);
    await show();
    expect(rows()[0]).not.toHaveTextContent("คะแนน");
    expect(within(rows()[0]).getByRole("link", { name: /^เล่นทั้งบท/ })).toBeInTheDocument();
  });

  it.each([["no lesson file", 365], ["an invalid lesson file", 1]])("keeps the page alive for %s: row without title or links", async (_n, day) => {
    if (day === 1) lessons.throwFor.add(1);
    else lessons.missing.add(day); // every day has a file now, so "no file" is simulated
    listDoneDays.mockResolvedValue([done(day, 0.5), done(2, 0.9)]);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await show();
    const [broken, ok] = rows();
    expect(broken).toHaveTextContent(`วันที่ ${day} · ไม่มีเนื้อหา`);
    expect(within(broken).queryAllByRole("link")).toEqual([]);
    expect(within(ok).getAllByRole("link").length).toBeGreaterThan(1);
    error.mockRestore();
  });

  it("explains an empty list honestly and links to today's lesson", async () => {
    listDoneDays.mockResolvedValue([]);
    await show();
    expect(screen.getByText("ยังไม่มีบทที่เรียนจบ เรียนบทแรกให้จบก่อน")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ไปบทเรียนวันนี้" })).toHaveAttribute("href", "/today");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows the database-error screen, not a crash", async () => {
    listDoneDays.mockRejectedValue(new Error("down"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await show();
    expect(screen.getByText("เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ลองใหม่" })).toHaveAttribute("href", "/practice");
    error.mockRestore();
  });

  it("has no controls for features that do not exist yet", async () => {
    await show();
    expect(document.body.textContent).not.toMatch(/เร็วๆ นี้|ประมาณ \d+ นาที|แนะนำสำหรับคุณ|จากบทวันที่/);
  });

  it("every link and summary is at least 44px tall (min-h-11 or taller)", async () => {
    await show();
    const targets = [...document.querySelectorAll("a, summary")];
    expect(targets.length).toBeGreaterThan(5);
    for (const el of targets) expect(el.className, el.textContent ?? "").toMatch(/\bmin-h-(1[1-9]|[2-9]\d)\b/);
  });

  it("is always rendered dynamically", async () => {
    expect((await import("./page")).dynamic).toBe("force-dynamic");
  });
});

describe("practice page: the vocabulary review card (plan 2.6 rule 26)", () => {
  const review = () => screen.getByRole("region", { name: "ทวนคำศัพท์" });
  beforeEach(() => {
    listDoneDays.mockResolvedValue([done(1, 0.94)]);
    getReviewSummary.mockReset();
  });

  it("due cards: shows how many CARDS are due and one primary link to /review, above the replay list", async () => {
    getReviewSummary.mockResolvedValue({ due: 12, withCard: 6 });
    await show();
    expect(within(review()).getByRole("heading", { level: 2, name: "ทวนคำศัพท์" })).toBeInTheDocument();
    expect(review()).toHaveTextContent("ถึงกำหนด 12 ใบ");
    expect(review()).not.toHaveTextContent("ประมาณ");
    const start = within(review()).getByRole("link", { name: "เริ่มทวน" });
    expect(start).toHaveAttribute("href", "/review");
    expect(start.className).toMatch(/\bbg-accent\b/);
    expect(start.className).toMatch(/\bmin-h-1[1-9]\b/);
    const replay = screen.getByRole("heading", { level: 2, name: "เล่นบทที่เรียนแล้วซ้ำ" });
    expect(review().compareDocumentPosition(replay) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("states the streak rule in one short line", async () => {
    getReviewSummary.mockResolvedValue({ due: 3, withCard: 6 });
    await show();
    expect(review()).toHaveTextContent("ทวนครบทุกใบที่ถึงกำหนด นับสตรีค");
  });

  it("nothing due: a calm line and no button", async () => {
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 6 });
    await show();
    expect(review()).toHaveTextContent("วันนี้ไม่มีคำถึงกำหนดทวน");
    expect(review()).not.toHaveTextContent("ถึงกำหนด 0");
    expect(within(review()).queryByRole("link")).toBeNull();
  });

  it("no cards at all yet: says so honestly, no button", async () => {
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 0 });
    listDoneDays.mockResolvedValue([]);
    await show();
    expect(review()).toHaveTextContent("ยังไม่มีคำให้ทวน เรียนบทแรกให้จบก่อน");
    expect(within(review()).queryByRole("link")).toBeNull();
    expect(review()).not.toHaveTextContent("วันนี้ไม่มีคำถึงกำหนด");
  });

  it("asks the summary with the learner and the server's clock", async () => {
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 0 });
    await show();
    expect(getReviewSummary).toHaveBeenCalledWith(expect.anything(), "local", expect.any(Date));
  });

  it("if the count cannot be read the lessons are still listed, and the card does not invent a number", async () => {
    getReviewSummary.mockRejectedValue(new Error("boom"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await show();
    expect(review()).toHaveTextContent("อ่านจำนวนคำที่ถึงกำหนดไม่ได้");
    expect(review()).not.toHaveTextContent(/\d+ ใบ/);
    expect(within(review()).queryByRole("link", { name: "เริ่มทวน" })).toBeNull();
    expect(screen.getByRole("list")).toBeInTheDocument();
    error.mockRestore();
  });
});

describe("practice page: monthly checkpoints (plan PR 6, D10)", () => {
  const ov = (afterDay: number, over: Record<string, unknown> = {}) => ({ afterDay, status: "not_taken", sittings: 0, latest: null, best: null, passed: false, completedToday: false, ...over });
  beforeEach(() => {
    lessons.throwFor.clear();
    lessons.missing.clear();
    lessons.override = null;
    listDoneDays.mockResolvedValue([done(1, 0.94)]);
    getReviewSummary.mockReset();
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 6 });
    getCheckpointOverview.mockReset();
  });

  it("shows a section between the vocabulary review card and the replay list, one row per open checkpoint with its status", async () => {
    getCheckpointOverview.mockResolvedValue([
      ov(30, { status: "passed", sittings: 2, latest: 0.6, best: 0.8, passed: true }),
      ov(60, { status: "not_passed", sittings: 1, latest: 0.699, best: 0.699 }),
      ov(90),
    ]);
    await show();
    const h2s = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(h2s).toEqual(["ทวนคำศัพท์", "บทพัฒนาจุดอ่อน", "คลังคำ", "แบบทดสอบประจำเดือน", "เลือกฝึกเอง", "เล่นบทที่เรียนแล้วซ้ำ"]);
    const links = within(screen.getByRole("list", { name: "แบบทดสอบประจำเดือน" })).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/checkpoint/30", "/checkpoint/60", "/checkpoint/90"]);
    expect(links[0]).toHaveTextContent("ผ่าน · ดีที่สุด 80%");
    expect(links[1]).toHaveTextContent("ยังไม่ผ่าน · ล่าสุด 69%");
    expect(links[2]).toHaveTextContent("ยังไม่ได้สอบ");
  });

  it("no checkpoint is open (no file, a broken file, day A not finished): no section, and the page is the old one", async () => {
    getCheckpointOverview.mockResolvedValue([]);
    await show();
    expect(screen.queryByText("แบบทดสอบประจำเดือน")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["ทวนคำศัพท์", "บทพัฒนาจุดอ่อน", "คลังคำ", "เลือกฝึกเอง", "เล่นบทที่เรียนแล้วซ้ำ"]);
    expect(screen.getAllByRole("list")).toHaveLength(1);
  });

  it("when the checkpoint query fails the section is left out, the rest of the page still works, and the error is logged", async () => {
    getCheckpointOverview.mockRejectedValue(new Error("db"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await show();
    expect(screen.queryByText("แบบทดสอบประจำเดือน")).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "เล่นบทที่เรียนแล้วซ้ำ" })).toBeInTheDocument();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("shows the bonus decks card (ชุดคำเสริม) under the review card; a failure to read it leaves only that card out", async () => {
    getCheckpointOverview.mockResolvedValue([]);
    getBonusOverview.mockResolvedValue({
      decks: [
        { level: "A1", total: 3, learned: 1, unlocked: true, unlockAfterDay: 60 },
        { level: "A2", total: 3, learned: 0, unlocked: false, unlockAfterDay: 150 },
        { level: "B1", total: 3, learned: 0, unlocked: false, unlockAfterDay: 270 },
        { level: "B2", total: 3, learned: 0, unlocked: false, unlockAfterDay: 365 },
      ],
      next: { level: "A1", ids: ["v-become", "v-bicycle"] },
    });
    const { unmount } = await show();
    const region = screen.getByRole("region", { name: "ชุดคำเสริม" });
    expect(within(region).getByRole("link", { name: "เรียนคำใหม่ 2 คำ (ชุด A1)" })).toHaveAttribute("href", "/bonus");
    expect(getBonusOverview).toHaveBeenCalledWith(expect.anything(), "local");
    unmount();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    getBonusOverview.mockRejectedValue(new Error("db down"));
    await show();
    expect(screen.queryByRole("region", { name: "ชุดคำเสริม" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "ฝึกเพิ่ม" })).toBeInTheDocument();
    err.mockRestore();
  });

  it("shows the weakness drills card (บทพัฒนาจุดอ่อน) under the review card; a failure to read it leaves only that card out", async () => {
    getCheckpointOverview.mockResolvedValue([]);
    getWeakPointsSummary.mockResolvedValue({
      today: "2026-11-25",
      fixed: [],
      points: [{
        angle: "skill", key: "listening", errorRate: 0.5, attempts: 6, status: "not_started", passedOn: null, tag: "weakness:skill:listening",
        recommended: true, retests: [], primary: "drill", secondary: null, note: null, label: { th: "ทักษะการฟัง", en: null },
      }],
    });
    const { unmount } = await show();
    const region = screen.getByRole("region", { name: "บทพัฒนาจุดอ่อน" });
    expect(within(region).getByText("ทักษะการฟัง")).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: /จุดอ่อนทั้งหมด/ })).toHaveAttribute("href", "/weak-points");
    expect(getWeakPointsSummary).toHaveBeenCalledWith(expect.anything(), "local", expect.any(Date));
    unmount();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    getWeakPointsSummary.mockRejectedValue(new Error("db down"));
    await show();
    expect(screen.queryByRole("region", { name: "บทพัฒนาจุดอ่อน" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "ฝึกเพิ่ม" })).toBeInTheDocument();
    err.mockRestore();
  });

  it("links the word bank (คลังคำ) right after the bonus decks card, with no database read of its own", async () => {
    getCheckpointOverview.mockResolvedValue([]);
    getBonusOverview.mockResolvedValue({ decks: [{ level: "A1", total: 3, learned: 0, unlocked: false, unlockAfterDay: 60 }], next: null });
    await show();
    const region = screen.getByRole("region", { name: "คลังคำ" });
    expect(within(region).getByRole("link", { name: "เปิดคลังคำ" })).toHaveAttribute("href", "/words");
    const bonus = screen.getByRole("region", { name: "ชุดคำเสริม" });
    expect(bonus.nextElementSibling).toBe(region);
  });
});

describe("practice page: เลือกฝึกเอง (a 10-question set of one skill, docs/plans/replay-plan.md section 9)", () => {
  const card = () => screen.getByRole("region", { name: "เลือกฝึกเอง" });

  it("sits right above the replay list", async () => {
    await show();
    const h2s = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(h2s.indexOf("เลือกฝึกเอง")).toBe(h2s.indexOf("เล่นบทที่เรียนแล้วซ้ำ") - 1);
  });

  it("links one set per skill that has at least 3 exercises, in skill order, with the set size (at most 10)", async () => {
    await show();
    const links = within(card()).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/practice/set?skill=pronunciation&n=1", "/practice/set?skill=listening&n=1", "/practice/set?skill=reading&n=1", "/practice/set?skill=writing&n=1",
    ]);
    expect(links[0]).toHaveAccessibleName("ฝึกออกเสียง 6 ข้อ");
    expect(links[1]).toHaveAccessibleName("ฝึกฟัง 10 ข้อ"); // 12 candidates, a set holds 10
    expect(links[2]).toHaveAccessibleName("ฝึกอ่าน 3 ข้อ");
  });

  it("shows a skill with too few exercises as a row without a link that says why", async () => {
    await show();
    const row = within(card()).getByText("ฝึกพูด").parentElement!;
    expect(row.tagName).not.toBe("A");
    expect(row).toHaveTextContent("ข้อยังไม่พอ");
  });

  it("states what a set is and that finishing one counts for the streak", async () => {
    await show();
    expect(within(card()).getByText(/คละจากบทที่เรียนจบแล้ว/)).toBeInTheDocument();
    expect(within(card()).getByText(/ทำจบชุด.*นับสตรีค/)).toBeInTheDocument();
  });

  it("says when lessons finished today join the sets", async () => {
    getPracticeSetOverview.mockResolvedValue({ ...SET_OVERVIEW, laterToday: true });
    await show();
    expect(within(card()).getByText("บทที่เรียนจบวันนี้จะเข้าชุดฝึกได้ตั้งแต่พรุ่งนี้")).toBeInTheDocument();
  });

  it("asks the overview with the learner and the server's clock", async () => {
    await show();
    expect(getPracticeSetOverview).toHaveBeenCalledWith(expect.anything(), "local", expect.any(Date));
  });

  it("is not shown when no lesson is finished (the empty state covers it)", async () => {
    listDoneDays.mockResolvedValue([]);
    await show();
    expect(screen.queryByRole("region", { name: "เลือกฝึกเอง" })).toBeNull();
  });

  it("a failure to read it leaves only this card out", async () => {
    getPracticeSetOverview.mockRejectedValue(new Error("db"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await show();
    expect(screen.queryByRole("region", { name: "เลือกฝึกเอง" })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "เล่นบทที่เรียนแล้วซ้ำ" })).toBeInTheDocument();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
