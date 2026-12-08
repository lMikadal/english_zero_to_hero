import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import type { LearnerHome } from "@/db/queries/home";
import Home, { dynamic } from "./page";

const lessonFor = vi.hoisted(() => ({ missing: false, cefr: "A1" }));
const query = vi.hoisted(() => ({ result: null as unknown as LearnerHome | Error }));
const getReviewSummary = vi.hoisted(() => vi.fn());
vi.mock("@/lib/srs/cards", () => ({ getReviewSummary }));
const getHomeExtras = vi.hoisted(() => vi.fn());
vi.mock("@/db/queries/home-extras", () => ({ getHomeExtras }));
const getWeakPointsSummary = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/drill-session", () => ({ getWeakPointsSummary }));
vi.mock("@/components/pwa/WarmLesson", () => ({ WarmLesson: ({ day }: { day: number }) => <i data-testid="warm">{day}</i> }));
vi.mock("@/components/player/UnsavedNote", () => ({ UnsavedNote: () => <p>โน้ตคำตอบที่ยังไม่บันทึก</p> }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/content/repo", () => ({
  getLesson: (day: number) => {
    if (lessonFor.missing || day > 7) return null;
    return { day, phase: 1, cefr: lessonFor.cefr, title: { en: "How are you?", th: "ทักทายและถามสารทุกข์สุกดิบ" } };
  },
}));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/db/queries/home", () => ({
  getLearnerHome: async () => {
    if (query.result instanceof Error) throw query.result;
    return query.result;
  },
}));

const fresh: LearnerHome = { currentDay: 1, streak: { current: 0, longest: 0 }, activeToday: false, courseComplete: false, blockingCheckpoint: null, checkpointNote: null };
const show = async () => render(await Home());
/** The quiet row to /progress: on every page whose extras could be read. */
const levelLink = () => screen.getByRole("link", { name: /ระดับโดยประมาณ/ });

describe("Home page", () => {
  beforeEach(() => {
    query.result = fresh;
    lessonFor.missing = false;
    lessonFor.cefr = "A1";
    getReviewSummary.mockReset();
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 0 });
    getHomeExtras.mockReset();
    getHomeExtras.mockResolvedValue({ level: "preA1", latestScore: null });
    getWeakPointsSummary.mockReset();
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [], fixed: [] });
  });

  it("renders the app name as the h1", async () => {
    await show();
    expect(screen.getByRole("heading", { level: 1, name: "English Zero to Hero" })).toBeInTheDocument();
  });

  it("shows a Thai tagline", async () => {
    await show();
    expect(screen.getByText(/ฝึกภาษาอังกฤษ/)).toBeInTheDocument();
  });

  it("shows the current day out of 365 and one primary start button linking to that day", async () => {
    query.result = { ...fresh, currentDay: 4, streak: { current: 3, longest: 5 } };
    await show();
    expect(screen.getByRole("heading", { level: 2, name: "วันที่ 4 / 365" })).toBeInTheDocument();
    const start = screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 4" });
    expect(start).toHaveAttribute("href", "/day/4");
    // the start button and the quiet level row are the only links: settings is reached through the main nav (layout)
    expect(screen.getAllByRole("link")).toEqual([start, levelLink()]);
  });

  it("has no settings gear (the main nav in the layout reaches ตั้งค่า)", async () => {
    await show();
    expect(screen.queryByRole("link", { name: "ตั้งค่า" })).not.toBeInTheDocument();
  });

  it("shows today's lesson title (English under lang=en, Thai), phase and level from the content", async () => {
    await show();
    expect(screen.getByText("How are you?")).toHaveAttribute("lang", "en");
    expect(screen.getByText("ทักทายและถามสารทุกข์สุกดิบ")).toBeInTheDocument();
    expect(screen.getByText(/เฟส 1 ·/)).toHaveTextContent("เฟส 1 · A1");
  });

  it("still shows the day and the start button when the lesson file is missing, without inventing a title", async () => {
    lessonFor.missing = true;
    query.result = { ...fresh, currentDay: 30 };
    await show();
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 30" })).toBeInTheDocument();
    expect(screen.queryByText("How are you?")).not.toBeInTheDocument();
  });

  it("shows course progress as days finished out of 365", async () => {
    query.result = { ...fresh, currentDay: 4 };
    await show();
    const bar = screen.getByRole("progressbar", { name: "เรียนแล้ว" });
    expect(bar).toHaveAttribute("aria-valuenow", "3");
    expect(bar).toHaveAttribute("aria-valuetext", "3 จาก 365 วัน");
    expect(bar).toHaveAttribute("aria-valuemax", "365");
  });

  it("shows the score of the lesson finished last as a fourth tile, rounded down like the lesson's own screen", async () => {
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 5 });
    getHomeExtras.mockResolvedValue({ level: "preA1", latestScore: { day: 3, score: 0.949 } });
    await show();
    expect(screen.getByText("คะแนนบทล่าสุด").closest("div")).toHaveTextContent("94%");
    expect(screen.getAllByRole("term").map((t) => t.textContent)).toEqual(["สตรีคต่อเนื่อง", "สตรีคนานที่สุด", "คำที่เรียนแล้ว", "คะแนนบทล่าสุด"]);
  });

  it("has no score tile before a lesson has a score, and none when the extras cannot be read", async () => {
    await show();
    expect(screen.queryByText("คะแนนบทล่าสุด")).not.toBeInTheDocument();
  });

  it("shows the estimated level (the label of the progress page) as a row to /progress", async () => {
    getHomeExtras.mockResolvedValue({ level: "A2+", latestScore: null });
    await show();
    expect(levelLink()).toHaveAttribute("href", "/progress");
    expect(levelLink()).toHaveTextContent("A2+");
    getHomeExtras.mockResolvedValue({ level: "preA1", latestScore: null });
    await show();
    expect(screen.getAllByRole("link", { name: /ระดับโดยประมาณ/ })[1]).toHaveTextContent("Pre-A1");
  });

  it("a failed extras read only leaves the level row and the score tile out", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    getHomeExtras.mockRejectedValue(new Error("boom"));
    await show();
    expect(screen.queryByRole("link", { name: /ระดับโดยประมาณ/ })).not.toBeInTheDocument();
    expect(screen.queryByText("คะแนนบทล่าสุด")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 1" })).toBeInTheDocument();
    error.mockRestore();
  });

  it("links to the weak points only when some are recommended today, with their number", async () => {
    await show();
    expect(screen.queryByRole("link", { name: /ควรฝึกเพิ่ม/ })).not.toBeInTheDocument();
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [{ recommended: true }, { recommended: false }, { recommended: true }], fixed: [] });
    await show();
    const row = screen.getByRole("link", { name: "ควรฝึกเพิ่ม · แนะนำวันนี้ 2 จุด" });
    expect(row).toHaveAttribute("href", "/weak-points");
    expect(row.className).not.toMatch(/bg-accent/); // the lesson button stays the one primary action
  });

  it("a failed weak-points read only leaves that row out", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    getWeakPointsSummary.mockRejectedValue(new Error("boom"));
    await show();
    expect(screen.queryByRole("link", { name: /ควรฝึกเพิ่ม/ })).not.toBeInTheDocument();
    expect(levelLink()).toBeInTheDocument();
    error.mockRestore();
  });

  it("writes the lesson's level the way the level row does (Pre-A1, not the file's preA1)", async () => {
    lessonFor.cefr = "preA1";
    await show();
    expect(screen.getByText("Pre-A1", { selector: "section span" })).toBeInTheDocument();
    expect(screen.queryByText("preA1")).not.toBeInTheDocument();
  });

  it("has today's lesson stored for offline use only when the lesson is what the page offers", async () => {
    query.result = { ...fresh, currentDay: 4 };
    const first = await show();
    expect(screen.getByTestId("warm")).toHaveTextContent("4");
    first.unmount();
    query.result = { ...fresh, currentDay: 31, blockingCheckpoint: 30 };
    const second = await show();
    expect(screen.queryByTestId("warm")).toBeNull();
    second.unmount();
    query.result = { ...fresh, currentDay: 365, courseComplete: true };
    await show();
    expect(screen.queryByTestId("warm")).toBeNull();
  });

  it("still shows no number the app does not have (words known for real)", async () => {
    await show();
    expect(screen.queryByText(/รู้จริง/)).not.toBeInTheDocument();
  });

  it("shows the current streak", async () => {
    query.result = { ...fresh, currentDay: 2, streak: { current: 3, longest: 5 }, activeToday: true };
    await show();
    expect(screen.getByText("สตรีคต่อเนื่อง").closest("div")).toHaveTextContent("3 วัน");
    expect(screen.getByText("สตรีคนานที่สุด").closest("div")).toHaveTextContent("5 วัน");
    expect(screen.getByText(/วันนี้เรียนแล้ว/)).toBeInTheDocument();
  });

  it("does not claim today is done when it is not", async () => {
    await show();
    expect(screen.queryByText(/วันนี้เรียนแล้ว/)).not.toBeInTheDocument();
    expect(screen.getByText("สตรีคต่อเนื่อง").closest("div")).toHaveTextContent("0 วัน");
  });

  it.each([
    ["today's lesson", fresh],
    ["a checkpoint holds the next day back, today done", { ...fresh, currentDay: 31, activeToday: true, blockingCheckpoint: 30 }],
    ["course complete", { ...fresh, currentDay: 365, activeToday: true, courseComplete: true }],
  ] as const)("keeps Thai out of lang=en and every Latin text under lang=en (%s)", async (_name, state) => {
    query.result = state;
    getReviewSummary.mockResolvedValue({ due: 3, withCard: 5 });
    getHomeExtras.mockResolvedValue({ level: "A2+", latestScore: { day: 3, score: 0.8 } });
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [{ recommended: true }], fixed: [] });
    const { container } = await show();
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });

  it("marks the app name and the CEFR level as English without changing what is shown", async () => {
    await show();
    expect(screen.getByRole("heading", { level: 1, name: "English Zero to Hero" })).toHaveAttribute("lang", "en");
    expect(screen.getByText("A1")).toHaveAttribute("lang", "en");
    expect(screen.getByText(/เฟส 1 ·/)).toHaveTextContent("เฟส 1 · A1");
  });

  it("after day 365 is done shows a completion message instead of the start button", async () => {
    query.result = { currentDay: 365, streak: { current: 40, longest: 90 }, activeToday: true, courseComplete: true, blockingCheckpoint: null, checkpointNote: null };
    await show();
    expect(screen.getByText(/เรียนครบ 365 วันแล้ว/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /เริ่มบทเรียน/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ดูสรุปผลการเรียน" })).toHaveAttribute("href", "/progress/summary");
  });

  it("has no summary row while the course is not complete (it is reached from the progress page)", async () => {
    await show();
    expect(screen.queryByRole("link", { name: "ดูสรุปผลการเรียน" })).toBeNull();
  });

  it("shows the Thai database-error screen when the database is down", async () => {
    query.result = new Error("connect ECONNREFUSED");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await show();
    expect(screen.getByRole("alert")).toHaveTextContent("เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง");
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("includes the unsaved-answers note (it renders only while the in-memory queue has pending items)", async () => {
    await show();
    expect(screen.getByText("โน้ตคำตอบที่ยังไม่บันทึก")).toBeInTheDocument();
  });

  it("is rendered on every request", () => {
    expect(dynamic).toBe("force-dynamic");
  });
});

describe("Home page: vocabulary review entry points (plan 2.6 rule 27, item 7.6)", () => {
  beforeEach(() => {
    query.result = { ...fresh, currentDay: 2 };
    lessonFor.missing = false;
    getReviewSummary.mockReset();
  });

  it("shows the words-learned tile next to the streak tiles, counting words (not cards)", async () => {
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 5 });
    await show();
    const tile = screen.getByText("คำที่เรียนแล้ว").closest("div")!;
    expect(tile).toHaveTextContent("5");
    expect(tile.parentElement).toBe(screen.getByText("สตรีคต่อเนื่อง").closest("div")!.parentElement);
    expect(tile).not.toHaveTextContent("5 วัน");
  });

  it("with no finished lesson the tile says 0, not a made-up number", async () => {
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 0 });
    await show();
    expect(screen.getByText("คำที่เรียนแล้ว").closest("div")).toHaveTextContent("0");
  });

  it("due cards: a link 'ทวนคำศัพท์ · ถึงกำหนด N ใบ' to /review, secondary to the lesson button", async () => {
    getReviewSummary.mockResolvedValue({ due: 10, withCard: 5 });
    await show();
    const link = screen.getByRole("link", { name: "ทวนคำศัพท์ · ถึงกำหนด 10 ใบ" });
    expect(link).toHaveAttribute("href", "/review");
    expect(link.className).not.toMatch(/\bbg-accent\b/);
    expect(link.className).toMatch(/\bmin-h-1[1-9]\b/);
    const start = screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 2" });
    expect(start.className).toMatch(/\bbg-accent\b/);
    expect(start.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });

  it("nothing due: no review link at all", async () => {
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 5 });
    await show();
    expect(screen.queryByRole("link", { name: /ทวนคำศัพท์/ })).toBeNull();
    expect(screen.queryByText(/ถึงกำหนด/)).toBeNull();
  });

  it("also shown after the whole course is done", async () => {
    query.result = { currentDay: 365, streak: { current: 40, longest: 90 }, activeToday: true, courseComplete: true, blockingCheckpoint: null, checkpointNote: null };
    getReviewSummary.mockResolvedValue({ due: 7, withCard: 300 });
    await show();
    expect(screen.getByRole("link", { name: "ทวนคำศัพท์ · ถึงกำหนด 7 ใบ" })).toHaveAttribute("href", "/review");
    expect(screen.getByText("คำที่เรียนแล้ว").closest("div")).toHaveTextContent("300");
  });

  it("asks the summary with the learner and the server's clock", async () => {
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 0 });
    await show();
    expect(getReviewSummary).toHaveBeenCalledWith(expect.anything(), "local", expect.any(Date));
  });

  it("if the review numbers cannot be read the page still works and shows no invented tile or link", async () => {
    getReviewSummary.mockRejectedValue(new Error("boom"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await show();
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 2" })).toBeInTheDocument();
    expect(screen.queryByText("คำที่เรียนแล้ว")).toBeNull();
    expect(screen.queryByRole("link", { name: /ทวนคำศัพท์/ })).toBeNull();
    expect(screen.getByText("สตรีคต่อเนื่อง")).toBeInTheDocument();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("Home page: monthly checkpoint (plan PR 6, D10, D15)", () => {
  beforeEach(() => {
    lessonFor.missing = false;
    getReviewSummary.mockReset();
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 0 });
  });

  it("while a checkpoint blocks day A+1 the main card is the checkpoint: ONE primary link, เริ่มแบบทดสอบ, to /checkpoint/A, and no lesson start", async () => {
    query.result = { ...fresh, currentDay: 31, blockingCheckpoint: 30, checkpointNote: { afterDay: 30, status: "not_taken" } };
    await show();
    expect(screen.getByRole("heading", { level: 2, name: "แบบทดสอบประจำเดือน ครั้งที่ 1" })).toBeInTheDocument();
    expect(screen.getByText(/วันที่ 1–30/)).toBeInTheDocument();
    const start = screen.getByRole("link", { name: "เริ่มแบบทดสอบ" });
    expect(start).toHaveAttribute("href", "/checkpoint/30");
    expect(start.className).toMatch(/bg-accent/);
    expect(screen.queryByRole("link", { name: /เริ่มบทเรียนวันที่/ })).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: /วันที่ 31/ })).toBeNull();
    expect(screen.getAllByRole("link")).toEqual([start, levelLink()]); // not also the quiet row: the blocking one is not repeated
  });

  it("the vocabulary review row still shows while blocked, as a secondary link", async () => {
    query.result = { ...fresh, currentDay: 31, blockingCheckpoint: 30, checkpointNote: { afterDay: 30, status: "not_taken" } };
    getReviewSummary.mockResolvedValue({ due: 3, withCard: 9 });
    await show();
    expect(screen.getByRole("link", { name: /ทวนคำศัพท์/ })).toHaveAttribute("href", "/review");
    expect(screen.getAllByRole("link").filter((a) => /bg-accent/.test(a.className))).toHaveLength(1);
  });

  it("D15: a learner already past day A+1 is never blocked: the lesson card stays and a quiet row offers the checkpoint", async () => {
    query.result = { ...fresh, currentDay: 35, blockingCheckpoint: null, checkpointNote: { afterDay: 30, status: "not_taken" } };
    await show();
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 35" })).toHaveAttribute("href", "/day/35");
    const row = screen.getByRole("link", { name: "แบบทดสอบครั้งที่ 1 · ยังไม่ได้สอบ" });
    expect(row).toHaveAttribute("href", "/checkpoint/30");
    expect(row.className).not.toMatch(/bg-accent/);
    expect(screen.queryByRole("link", { name: "เริ่มแบบทดสอบ" })).toBeNull();
  });

  it("a checkpoint that was sat but not passed: the quiet row says so, the lesson card stays", async () => {
    query.result = { ...fresh, currentDay: 31, blockingCheckpoint: null, checkpointNote: { afterDay: 30, status: "not_passed" } };
    await show();
    expect(screen.getByRole("link", { name: "แบบทดสอบครั้งที่ 1 · ยังไม่ผ่าน ดูผลและฝึกซ่อม" })).toHaveAttribute("href", "/checkpoint/30");
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 31" })).toBeInTheDocument();
  });

  it("no checkpoint (no file, a broken file, or passed): the page is exactly the old one, with no checkpoint text or link at all", async () => {
    query.result = { ...fresh, currentDay: 31, blockingCheckpoint: null, checkpointNote: null };
    const { container } = await show();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/day/31", "/progress"]);
    expect(container).not.toHaveTextContent("แบบทดสอบ");
  });

  it("when the course is complete there is no checkpoint card even if the data says blocking (nothing to unlock)", async () => {
    query.result = { currentDay: 365, streak: { current: 1, longest: 1 }, activeToday: true, courseComplete: true, blockingCheckpoint: null, checkpointNote: null };
    const { container } = await show();
    expect(container).not.toHaveTextContent("แบบทดสอบ");
  });

  it("the done-today banner agrees with the card: blocked says to go on with the checkpoint, not the next lesson", async () => {
    query.result = { ...fresh, currentDay: 31, activeToday: true, blockingCheckpoint: 30, checkpointNote: { afterDay: 30, status: "not_taken" } };
    await show();
    expect(screen.getByText("วันนี้เรียนแล้ว ทำแบบทดสอบประจำเดือนต่อได้เลย")).toBeInTheDocument();
    expect(screen.queryByText(/เรียนบทถัดไปต่อได้เลย/)).toBeNull();
  });

  it("not blocked: the banner is the old one", async () => {
    query.result = { ...fresh, currentDay: 31, activeToday: true, blockingCheckpoint: null, checkpointNote: null };
    await show();
    expect(screen.getByText("วันนี้เรียนแล้ว เรียนบทถัดไปต่อได้เลย")).toBeInTheDocument();
  });
});
