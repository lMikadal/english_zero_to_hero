import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { smallTargets } from "@/components/exercises/touch-target-check";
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
const getRewards = vi.hoisted(() => vi.fn());
vi.mock("@/db/queries/rewards", () => ({ getRewards }));
vi.mock("@/components/rewards/CheckInButton", () => ({
  CheckInButton: ({ checkedInToday }: { checkedInToday: boolean }) => <p data-testid="check-in">{checkedInToday ? "เช็คอินแล้ว (จำลอง)" : "ยังไม่เช็คอิน (จำลอง)"}</p>,
}));
const jigsaw = vi.hoisted(() => ({ broken: false }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/content/repo", () => ({
  getJigsawCollection: () => {
    if (jigsaw.broken) throw new Error("content/jigsaw: bad file");
    return [{ n: 1, fromDay: 1 }, { n: 2, fromDay: 3 }];
  },
  getLesson: (day: number) => {
    if (lessonFor.missing || day > 7) return null;
    return {
      day,
      phase: 1,
      cefr: lessonFor.cefr,
      estimatedMinutes: 25,
      title: { en: `How are you? ${day}`, th: `ทักทายและถามสารทุกข์สุกดิบ ${day}` },
      objectives: [
        { en: "Greet someone and say your name", th: "ทักทายและบอกชื่อตัวเองได้" },
        { en: "Hear and say the /æ/ sound", th: "ฟังและออกเสียง /æ/ ได้" },
      ],
    };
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
/** day 4 to do: days 1-3 finished on earlier days */
const onDay4: LearnerHome = { ...fresh, currentDay: 4, streak: { current: 3, longest: 5 } };
const extras = (over: object = {}) => ({ level: "preA1", latestScore: null, finishedToday: null, ...over });
const rewards = (over: object = {}) => ({
  balance: 6, lifetime: 10, level: 2, checkedInToday: false, picture: { status: "open", n: 1 }, piecesOpen: [4], ...over,
});
beforeEach(() => {
  getRewards.mockReset();
  getRewards.mockResolvedValue(rewards());
  jigsaw.broken = false;
});
const show = async () => render(await Home());
const block = () => screen.getByRole("region", { name: "บทเรียนวันนี้" });
const strip = () => screen.getByRole("region", { name: "ตัวเลขของคุณ" });
const stops = (el: HTMLElement) => [...el.querySelectorAll("[data-day]")].map((g) => `${g.getAttribute("data-day")}:${g.getAttribute("data-state")}`);
/** The quiet row to /progress: on every page whose extras could be read. */
const levelLink = () => screen.getByRole("link", { name: /ระดับโดยประมาณ/ });
const classesOf = (root: Element) => [root, ...root.querySelectorAll("*")].map((e) => e.getAttribute("class") ?? "").join(" ");

describe("Home page", () => {
  beforeEach(() => {
    query.result = fresh;
    lessonFor.missing = false;
    lessonFor.cefr = "A1";
    getReviewSummary.mockReset();
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 0 });
    getHomeExtras.mockReset();
    getHomeExtras.mockResolvedValue(extras());
    getWeakPointsSummary.mockReset();
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [], fixed: [] });
  });

  it("renders the app name as the h1, in English", async () => {
    await show();
    expect(screen.getByRole("heading", { level: 1, name: "English Zero to Hero" })).toHaveAttribute("lang", "en");
  });

  it("shows a Thai tagline", async () => {
    await show();
    expect(screen.getByText(/ฝึกภาษาอังกฤษ/)).toBeInTheDocument();
  });

  it("has no settings gear (the main nav in the layout reaches ตั้งค่า)", async () => {
    await show();
    expect(screen.queryByRole("link", { name: "ตั้งค่า" })).not.toBeInTheDocument();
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

  it("has today's lesson stored for offline use only when the lesson is what the page offers", async () => {
    query.result = onDay4;
    const first = await show();
    expect(screen.getByTestId("warm")).toHaveTextContent("4");
    first.unmount();
    query.result = { ...fresh, currentDay: 4, activeToday: true };
    getHomeExtras.mockResolvedValue(extras({ finishedToday: 3 })); // done today: the next lesson is still offered
    const done = await show();
    expect(screen.getByTestId("warm")).toHaveTextContent("4");
    done.unmount();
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

  it.each([
    ["a new learner", fresh, extras()],
    ["today's lesson to do", onDay4, extras({ latestScore: { day: 3, score: 0.8 } })],
    ["today's lesson done", { ...onDay4, activeToday: true }, extras({ latestScore: { day: 3, score: 0.8 }, finishedToday: 3 })],
    ["a checkpoint holds the next day back, today done", { ...fresh, currentDay: 31, activeToday: true, blockingCheckpoint: 30 }, extras()],
    ["course complete", { ...fresh, currentDay: 365, activeToday: true, courseComplete: true }, extras()],
  ] as const)("keeps Thai out of lang=en and every Latin text under lang=en (%s)", async (_name, state, ex) => {
    query.result = state;
    getReviewSummary.mockResolvedValue({ due: 3, withCard: 5 });
    getHomeExtras.mockResolvedValue({ ...ex, level: "A2+" });
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [{ recommended: true }], fixed: [] });
    const { container } = await show();
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });

  it.each([
    ["a new learner", fresh, extras()],
    ["today's lesson to do", onDay4, extras({ latestScore: { day: 3, score: 0.8 } })],
    ["today's lesson done", { ...onDay4, activeToday: true }, extras({ latestScore: { day: 3, score: 0.8 }, finishedToday: 3 })],
    ["a checkpoint holds the next day back", { ...fresh, currentDay: 31, activeToday: true, blockingCheckpoint: 30 }, extras()],
    ["course complete", { ...fresh, currentDay: 365, activeToday: true, courseComplete: true }, extras()],
  ] as const)("ui-v3 system: Thai never under 14px, two radii only, 44px targets (%s)", async (_name, state, ex) => {
    getReviewSummary.mockResolvedValue({ due: 3, withCard: 5 });
    getHomeExtras.mockResolvedValue(ex);
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [{ recommended: true }], fixed: [] });
    query.result = { ...state, checkpointNote: state.blockingCheckpoint === null && !state.courseComplete ? { afterDay: 30, status: "not_passed" } : null };
    const { container } = await show();
    const classes = classesOf(container);
    expect(classes).not.toMatch(/\btext-(xs|\[1[0-3]px\])/);
    expect(classes).not.toMatch(/\brounded-(sm|md|lg|2xl|3xl)\b|\brounded(?=\s|$)/);
    expect(smallTargets(container)).toEqual([]);
  });
});

describe("Home page: today's lesson to do (ui-v3 home-todo, design A)", () => {
  beforeEach(() => {
    query.result = onDay4;
    lessonFor.missing = false;
    lessonFor.cefr = "A1";
    getReviewSummary.mockReset();
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 12 });
    getHomeExtras.mockReset();
    getHomeExtras.mockResolvedValue(extras({ latestScore: { day: 3, score: 0.889 } }));
    getWeakPointsSummary.mockReset();
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [], fixed: [] });
  });

  it("one block: the day out of 365, the title, the time and level, and the one primary start button", async () => {
    await show();
    const b = block();
    expect(within(b).getByText("บทเรียนวันนี้")).toBeInTheDocument();
    expect(within(b).getByRole("heading", { level: 2, name: "วันที่ 4 / 365" })).toBeInTheDocument();
    expect(within(b).getByText("How are you? 4")).toHaveAttribute("lang", "en");
    expect(within(b).getByText("ทักทายและถามสารทุกข์สุกดิบ 4")).toBeInTheDocument();
    expect(within(b).getByText("ประมาณ 25 นาที")).toBeInTheDocument();
    expect(within(b).getByText(/^เฟส 1 ระดับ/)).toHaveTextContent("เฟส 1 ระดับ A1");
    expect(within(b).getByText("A1")).toHaveAttribute("lang", "en");
    const start = within(b).getByRole("link", { name: "เริ่มบทเรียนวันที่ 4" });
    expect(start).toHaveAttribute("href", "/day/4");
    expect(start.className).toMatch(/\bbg-accent\b/);
    expect(screen.getAllByRole("link").filter((a) => /\bbg-accent\b/.test(a.className))).toEqual([start]);
  });

  it("the block is a card colour with no border and the 20px radius (design A, not the accent block of B)", async () => {
    await show();
    expect(block().className).toMatch(/\bbg-card\b/);
    expect(block().className).toMatch(/rounded-\[20px\]/);
    expect(block().className).not.toMatch(/\bborder\b|\bbg-accent\b/);
  });

  it("writes the lesson's level the way the level row does (Pre-A1, not the file's preA1)", async () => {
    lessonFor.cefr = "preA1";
    await show();
    expect(within(block()).getByText("Pre-A1")).toHaveAttribute("lang", "en");
    expect(screen.queryByText("preA1")).not.toBeInTheDocument();
  });

  it("the ทางเดิน line inside the block: finished days solid, today a ring, from the learner's day", async () => {
    await show();
    expect(stops(block())).toEqual(["2:done", "3:done", "4:today", "5:next", "6:next"]);
  });

  it("still shows the day and the start button when the lesson file is missing, without inventing a title or a time", async () => {
    lessonFor.missing = true;
    query.result = { ...onDay4, currentDay: 30 };
    await show();
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 30" })).toBeInTheDocument();
    expect(screen.queryByText(/How are you/)).not.toBeInTheDocument();
    expect(screen.queryByText(/นาที/)).not.toBeInTheDocument();
    expect(screen.queryByText(/เฟส/)).not.toBeInTheDocument();
  });

  it("the other numbers are a quiet strip under the block: days finished, streak, words, last score, no boxes", async () => {
    await show();
    const s = strip();
    expect(block().compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(s).getByText("เรียนแล้ว 3 จาก 365 วัน")).toBeInTheDocument();
    const bar = within(s).getByRole("progressbar", { name: "เรียนแล้ว" });
    expect(bar).toHaveAttribute("aria-valuenow", "3");
    expect(bar).toHaveAttribute("aria-valuemax", "365");
    expect(bar).toHaveAttribute("aria-valuetext", "3 จาก 365 วัน");
    expect(within(s).getAllByRole("term").map((t) => t.textContent)).toEqual(["สตรีค", "คำที่เรียนแล้ว", "คะแนนบทล่าสุด"]);
    expect(within(s).getAllByRole("definition").map((d) => d.textContent)).toEqual(["3 วัน", "12 คำ", "88%"]); // rounded down
    expect(classesOf(s)).not.toMatch(/\bbg-card\b|\brounded-\[20px\]/);
  });

  it("keeps the longest streak as a quiet line in the strip", async () => {
    await show();
    expect(within(strip()).getByText("สตรีคนานที่สุด 5 วัน")).toBeInTheDocument();
  });

  it("no score cell before a lesson has a score", async () => {
    getHomeExtras.mockResolvedValue(extras());
    await show();
    expect(within(strip()).getAllByRole("term").map((t) => t.textContent)).toEqual(["สตรีค", "คำที่เรียนแล้ว"]);
  });

  it("shows the estimated level (the label of the progress page) as a quiet row to /progress at the end of the strip", async () => {
    getHomeExtras.mockResolvedValue(extras({ level: "A2+" }));
    await show();
    expect(within(strip()).getByRole("link", { name: "ระดับโดยประมาณ A2+" })).toHaveAttribute("href", "/progress");
    expect(within(levelLink()).getByText("A2+")).toHaveAttribute("lang", "en");
  });

  it("with nothing else to offer the start button, the rewards row and the level row are the only links", async () => {
    await show();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/day/4", "/rewards", "/progress"]);
  });

  it("a failed extras read only leaves the level row and the score cell out; the block stays a lesson to do", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    getHomeExtras.mockRejectedValue(new Error("boom"));
    query.result = { ...onDay4, activeToday: true };
    await show();
    expect(screen.queryByRole("link", { name: /ระดับโดยประมาณ/ })).not.toBeInTheDocument();
    expect(screen.queryByText("คะแนนบทล่าสุด")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 4" }).className).toMatch(/\bbg-accent\b/);
    error.mockRestore();
  });

  it("only a review or practice today (no lesson finished today) keeps the lesson as the thing to do", async () => {
    query.result = { ...onDay4, activeToday: true };
    await show();
    expect(screen.queryByText("เจอกันพรุ่งนี้")).toBeNull();
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 4" }).className).toMatch(/\bbg-accent\b/);
  });

  it("links to the weak points only when some are recommended today, with their number, as a quiet row", async () => {
    await show();
    expect(screen.queryByRole("link", { name: /ควรฝึกเพิ่ม/ })).not.toBeInTheDocument();
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [{ recommended: true }, { recommended: false }, { recommended: true }], fixed: [] });
    await show();
    const row = screen.getByRole("link", { name: "ควรฝึกเพิ่ม แนะนำวันนี้ 2 จุด" });
    expect(row).toHaveAttribute("href", "/weak-points");
    expect(row.className).not.toMatch(/bg-accent/);
  });

  it("a failed weak-points read only leaves that row out", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    getWeakPointsSummary.mockRejectedValue(new Error("boom"));
    await show();
    expect(screen.queryByRole("link", { name: /ควรฝึกเพิ่ม/ })).not.toBeInTheDocument();
    expect(levelLink()).toBeInTheDocument();
    error.mockRestore();
  });

  it("under the block: today's check-in, then one quiet row of points, level and jigsaw to /rewards", async () => {
    await show();
    expect(screen.getByTestId("check-in")).toHaveTextContent("ยังไม่เช็คอิน");
    const row = screen.getByRole("link", { name: /แต้ม 6.*เลเวล 2.*จิ๊กซอว์ 1\/9/ });
    expect(row).toHaveAttribute("href", "/rewards");
    // each number stays with its label at 360px
    expect(row.querySelectorAll(".whitespace-nowrap")).toHaveLength(3);
    expect(getRewards).toHaveBeenCalledWith({}, "local", expect.any(Date), [{ n: 1, fromDay: 1 }, { n: 2, fromDay: 3 }]);
    // right under the block, before the numbers strip
    const order = [block(), screen.getByTestId("check-in"), row, strip()];
    for (let i = 1; i < order.length; i++) expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("checked in already: the check-in shows its done state", async () => {
    getRewards.mockResolvedValue(rewards({ checkedInToday: true }));
    await show();
    expect(screen.getByTestId("check-in")).toHaveTextContent("เช็คอินแล้ว");
  });

  it("no current picture: the row says jigsaw without a count", async () => {
    getRewards.mockResolvedValue(rewards({ picture: { status: "finish_day", day: 3 }, piecesOpen: [] }));
    await show();
    const row = screen.getByRole("link", { name: /แต้ม 6/ });
    expect(row).toHaveTextContent(/จิ๊กซอว์$/);
  });

  it("a broken picture collection only leaves the jigsaw count out (points and check-in stay)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    jigsaw.broken = true;
    await show();
    expect(getRewards).toHaveBeenCalledWith({}, "local", expect.any(Date), []);
    expect(screen.getByRole("link", { name: /แต้ม 6/ })).not.toHaveTextContent(/\d\/9/);
    expect(screen.getByTestId("check-in")).toBeInTheDocument();
    error.mockRestore();
  });

  it("a failed rewards read leaves the check-in and the row out, nothing invented", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    getRewards.mockRejectedValue(new Error("boom"));
    const { container } = await show();
    expect(screen.queryByTestId("check-in")).toBeNull();
    expect(container).not.toHaveTextContent(/แต้ม/);
    expect(block()).toBeInTheDocument();
    error.mockRestore();
  });
});

describe("Home page: today's lesson done (ui-v3 home-done)", () => {
  beforeEach(() => {
    query.result = { ...fresh, currentDay: 3, streak: { current: 2, longest: 2 }, activeToday: true };
    lessonFor.missing = false;
    getReviewSummary.mockReset();
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 12 });
    getHomeExtras.mockReset();
    getHomeExtras.mockResolvedValue(extras({ latestScore: { day: 2, score: 0.869 }, finishedToday: 2 }));
    getWeakPointsSummary.mockReset();
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [], fixed: [] });
  });

  it("the block says today is done and see you tomorrow, with the lesson just finished and its score", async () => {
    await show();
    const b = block();
    expect(within(b).getByText("วันนี้เรียนแล้ว")).toBeInTheDocument();
    expect(within(b).getByRole("heading", { level: 2, name: "เจอกันพรุ่งนี้" })).toBeInTheDocument();
    const line = within(b).getByText(/จบแล้ว/);
    expect(line).toHaveTextContent("วันที่ 2 How are you? 2 จบแล้ว ได้คะแนน 86% จะเรียนบทถัดไปต่อเลยก็ได้");
    expect(within(line).getByText("How are you? 2")).toHaveAttribute("lang", "en");
  });

  it("the next lesson is a secondary button, not the accent one", async () => {
    await show();
    const next = within(block()).getByRole("link", { name: "เริ่มบทเรียนวันที่ 3" });
    expect(next).toHaveAttribute("href", "/day/3");
    expect(next.className).not.toMatch(/\bbg-accent\b/);
    expect(next.className).toMatch(/\bborder-line\b/);
    expect(screen.getAllByRole("link").filter((a) => /\bbg-accent\b/.test(a.className))).toEqual([]);
  });

  it("the ทางเดิน line shows today's day as finished, with no ring", async () => {
    await show();
    expect(stops(block())).toEqual(["1:done", "2:done", "3:next", "4:next", "5:next"]);
  });

  it("no score in the sentence when the lesson finished today has none", async () => {
    getHomeExtras.mockResolvedValue(extras({ latestScore: { day: 1, score: 0.9 }, finishedToday: 2 }));
    await show();
    expect(within(block()).getByText(/จบแล้ว/)).toHaveTextContent("วันที่ 2 How are you? 2 จบแล้ว จะเรียนบทถัดไปต่อเลยก็ได้");
  });

  it("without the lesson file the sentence still names the day, with no invented title", async () => {
    lessonFor.missing = true;
    await show();
    expect(within(block()).getByText(/จบแล้ว/)).toHaveTextContent("วันที่ 2 จบแล้ว ได้คะแนน 86% จะเรียนบทถัดไปต่อเลยก็ได้");
  });

  it("keeps the strip with today counted", async () => {
    await show();
    expect(within(strip()).getByText("เรียนแล้ว 2 จาก 365 วัน")).toBeInTheDocument();
    expect(within(strip()).getAllByRole("definition").map((d) => d.textContent)).toEqual(["2 วัน", "12 คำ", "86%"]);
  });
});

describe("Home page: a new learner (ui-v3 home-new)", () => {
  beforeEach(() => {
    query.result = fresh;
    lessonFor.missing = false;
    getReviewSummary.mockReset();
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 0 });
    getHomeExtras.mockReset();
    getHomeExtras.mockResolvedValue(extras());
    getWeakPointsSummary.mockReset();
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [], fixed: [] });
  });

  it("names the first lesson and what it gives, from the lesson file's objectives", async () => {
    await show();
    const b = block();
    expect(within(b).getByText("บทเรียนแรกของคุณ")).toBeInTheDocument();
    expect(within(b).getByRole("heading", { level: 2, name: "วันที่ 1 / 365" })).toBeInTheDocument();
    expect(within(b).getByText("เรียนจบบทนี้แล้วจะ")).toBeInTheDocument();
    expect(within(within(b).getByRole("list", { name: "เรียนจบบทนี้แล้วจะ" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "ทักทายและบอกชื่อตัวเองได้",
      "ฟังและออกเสียง /æ/ ได้",
    ]);
    expect(within(b).getByText("ประมาณ 25 นาที")).toBeInTheDocument();
    const start = within(b).getByRole("link", { name: "เริ่มบทเรียนวันที่ 1" });
    expect(start).toHaveAttribute("href", "/day/1");
    expect(start.className).toMatch(/\bbg-accent\b/);
  });

  it("shows no 0 days and no empty numbers, but says when the streak starts", async () => {
    const { container } = await show();
    expect(container).not.toHaveTextContent(/\b0 วัน|0 จาก 365/);
    expect(screen.queryByRole("region", { name: "ตัวเลขของคุณ" })).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText("เรียนจบบทแรกวันนี้ สตรีคจะเริ่มนับเป็นวันที่ 1")).toBeInTheDocument();
  });

  it("the ทางเดิน line starts at day 1 as today", async () => {
    await show();
    expect(stops(block())).toEqual(["1:today", "2:next", "3:next", "4:next", "5:next"]);
  });

  it("keeps the level row (the link to /progress) under the streak line", async () => {
    await show();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/day/1", "/rewards", "/progress"]);
    expect(levelLink()).toHaveTextContent("Pre-A1");
  });

  it("without the lesson file: the day and the start button, no goals", async () => {
    lessonFor.missing = true;
    await show();
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 1" })).toBeInTheDocument();
    expect(screen.queryByText("เรียนจบบทนี้แล้วจะ")).toBeNull();
  });
});

describe("Home page: course complete", () => {
  beforeEach(() => {
    query.result = { currentDay: 365, streak: { current: 40, longest: 90 }, activeToday: true, courseComplete: true, blockingCheckpoint: null, checkpointNote: null };
    getReviewSummary.mockReset();
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 300 });
    getHomeExtras.mockReset();
    getHomeExtras.mockResolvedValue(extras({ finishedToday: 365 }));
  });

  it("shows a completion message and the summary row instead of the start button", async () => {
    await show();
    expect(screen.getByText(/เรียนครบ 365 วันแล้ว/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /เริ่มบทเรียน/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ดูสรุปผลการเรียน" })).toHaveAttribute("href", "/progress/summary");
    expect(within(strip()).getByText("เรียนแล้ว 365 จาก 365 วัน")).toBeInTheDocument();
  });

  it("has no summary row while the course is not complete (it is reached from the progress page)", async () => {
    query.result = fresh;
    await show();
    expect(screen.queryByRole("link", { name: "ดูสรุปผลการเรียน" })).toBeNull();
  });
});

describe("Home page: vocabulary review entry points (plan 2.6 rule 27, item 7.6)", () => {
  beforeEach(() => {
    query.result = { ...fresh, currentDay: 2, streak: { current: 1, longest: 1 } };
    lessonFor.missing = false;
    getReviewSummary.mockReset();
    getHomeExtras.mockReset();
    getHomeExtras.mockResolvedValue(extras());
    getWeakPointsSummary.mockReset();
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [], fixed: [] });
  });

  it("shows the words-learned cell next to the streak, counting words (not cards)", async () => {
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 5 });
    await show();
    const cell = screen.getByText("คำที่เรียนแล้ว").closest("div")!;
    expect(cell).toHaveTextContent("5 คำ");
    expect(cell.parentElement).toBe(screen.getByText("สตรีค").closest("div")!.parentElement);
  });

  it("due cards: a row 'ทวนคำศัพท์ ถึงกำหนด N ใบ' to /review inside the lesson block, under the start button", async () => {
    getReviewSummary.mockResolvedValue({ due: 10, withCard: 5 });
    await show();
    const link = within(block()).getByRole("link", { name: "ทวนคำศัพท์ ถึงกำหนด 10 ใบ" });
    expect(link).toHaveAttribute("href", "/review");
    expect(link.className).not.toMatch(/\bbg-accent\b/);
    expect(link.className).toMatch(/\bmin-h-1[1-9]\b/);
    const start = screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 2" });
    expect(start.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(4); // start, review row, rewards row, level row
  });

  it("the review row is in the block on the done day too", async () => {
    query.result = { ...fresh, currentDay: 2, streak: { current: 1, longest: 1 }, activeToday: true };
    getHomeExtras.mockResolvedValue(extras({ finishedToday: 1 }));
    getReviewSummary.mockResolvedValue({ due: 4, withCard: 5 });
    await show();
    expect(within(block()).getByRole("link", { name: "ทวนคำศัพท์ ถึงกำหนด 4 ใบ" })).toHaveAttribute("href", "/review");
  });

  it("nothing due: no review row at all", async () => {
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 5 });
    await show();
    expect(screen.queryByRole("link", { name: /ทวนคำศัพท์/ })).toBeNull();
    expect(screen.queryByText(/ถึงกำหนด/)).toBeNull();
  });

  it("also shown after the whole course is done", async () => {
    query.result = { currentDay: 365, streak: { current: 40, longest: 90 }, activeToday: true, courseComplete: true, blockingCheckpoint: null, checkpointNote: null };
    getReviewSummary.mockResolvedValue({ due: 7, withCard: 300 });
    await show();
    expect(screen.getByRole("link", { name: "ทวนคำศัพท์ ถึงกำหนด 7 ใบ" })).toHaveAttribute("href", "/review");
    expect(screen.getByText("คำที่เรียนแล้ว").closest("div")).toHaveTextContent("300");
  });

  it("asks the summary with the learner and the server's clock", async () => {
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 0 });
    await show();
    expect(getReviewSummary).toHaveBeenCalledWith(expect.anything(), "local", expect.any(Date));
  });

  it("if the review numbers cannot be read the page still works and shows no invented cell or row", async () => {
    getReviewSummary.mockRejectedValue(new Error("boom"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await show();
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 2" })).toBeInTheDocument();
    expect(screen.queryByText("คำที่เรียนแล้ว")).toBeNull();
    expect(screen.queryByRole("link", { name: /ทวนคำศัพท์/ })).toBeNull();
    expect(screen.getByText("สตรีค")).toBeInTheDocument();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("Home page: monthly checkpoint (plan PR 6, D10, D15)", () => {
  beforeEach(() => {
    lessonFor.missing = false;
    getReviewSummary.mockReset();
    getReviewSummary.mockResolvedValue({ due: 0, withCard: 0 });
    getHomeExtras.mockReset();
    getHomeExtras.mockResolvedValue(extras());
    getWeakPointsSummary.mockReset();
    getWeakPointsSummary.mockResolvedValue({ today: "2026-12-08", points: [], fixed: [] });
  });

  it("while a checkpoint blocks day A+1 the main block is the checkpoint: ONE primary link, เริ่มแบบทดสอบ, and no lesson start", async () => {
    query.result = { ...fresh, currentDay: 31, blockingCheckpoint: 30, checkpointNote: { afterDay: 30, status: "not_taken" } };
    await show();
    expect(screen.getByRole("heading", { level: 2, name: "แบบทดสอบประจำเดือน ครั้งที่ 1" })).toBeInTheDocument();
    expect(screen.getByText(/วันที่ 1–30/)).toBeInTheDocument();
    const start = screen.getByRole("link", { name: "เริ่มแบบทดสอบ" });
    expect(start).toHaveAttribute("href", "/checkpoint/30");
    expect(start.className).toMatch(/bg-accent/);
    expect(screen.queryByRole("link", { name: /เริ่มบทเรียนวันที่/ })).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: /วันที่ 31/ })).toBeNull();
    expect(screen.getAllByRole("link")).toEqual([start, screen.getByRole("link", { name: /^แต้ม/ }), levelLink()]); // not also the quiet row: the blocking one is not repeated
  });

  it("the checkpoint block is a ui-v3 block: card colour, 20px radius, no border", async () => {
    query.result = { ...fresh, currentDay: 31, blockingCheckpoint: 30, checkpointNote: { afterDay: 30, status: "not_taken" } };
    await show();
    const card = screen.getByRole("region", { name: "แบบทดสอบประจำเดือน" });
    expect(card.className).toMatch(/rounded-\[20px\]/);
    expect(card.className).not.toMatch(/\bborder\b/);
  });

  it("the vocabulary review row still shows while blocked, inside the checkpoint block, as a secondary link", async () => {
    query.result = { ...fresh, currentDay: 31, blockingCheckpoint: 30, checkpointNote: { afterDay: 30, status: "not_taken" } };
    getReviewSummary.mockResolvedValue({ due: 3, withCard: 9 });
    await show();
    const card = screen.getByRole("region", { name: "แบบทดสอบประจำเดือน" });
    expect(within(card).getByRole("link", { name: /ทวนคำศัพท์/ })).toHaveAttribute("href", "/review");
    expect(screen.getAllByRole("link").filter((a) => /bg-accent/.test(a.className))).toHaveLength(1);
  });

  it("D15: a learner already past day A+1 is never blocked: the lesson block stays and a quiet row offers the checkpoint", async () => {
    query.result = { ...fresh, currentDay: 35, blockingCheckpoint: null, checkpointNote: { afterDay: 30, status: "not_taken" } };
    await show();
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 35" })).toHaveAttribute("href", "/day/35");
    const row = screen.getByRole("link", { name: "แบบทดสอบครั้งที่ 1 · ยังไม่ได้สอบ" });
    expect(row).toHaveAttribute("href", "/checkpoint/30");
    expect(row.className).not.toMatch(/bg-accent/);
    expect(screen.queryByRole("link", { name: "เริ่มแบบทดสอบ" })).toBeNull();
  });

  it("a checkpoint that was sat but not passed: the quiet row says so, the lesson block stays", async () => {
    query.result = { ...fresh, currentDay: 31, blockingCheckpoint: null, checkpointNote: { afterDay: 30, status: "not_passed" } };
    await show();
    expect(screen.getByRole("link", { name: "แบบทดสอบครั้งที่ 1 · ยังไม่ผ่าน ดูผลและฝึกซ่อม" })).toHaveAttribute("href", "/checkpoint/30");
    expect(screen.getByRole("link", { name: "เริ่มบทเรียนวันที่ 31" })).toBeInTheDocument();
  });

  it("no checkpoint (no file, a broken file, or passed): no checkpoint text or link at all", async () => {
    query.result = { ...fresh, currentDay: 31, blockingCheckpoint: null, checkpointNote: null };
    const { container } = await show();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/day/31", "/rewards", "/progress"]);
    expect(container).not.toHaveTextContent("แบบทดสอบ");
  });

  it("when the course is complete there is no checkpoint block (nothing to unlock)", async () => {
    query.result = { currentDay: 365, streak: { current: 1, longest: 1 }, activeToday: true, courseComplete: true, blockingCheckpoint: null, checkpointNote: null };
    const { container } = await show();
    expect(container).not.toHaveTextContent("แบบทดสอบ");
  });

  it("done today while blocked: the line under the block points at the checkpoint, not the next lesson", async () => {
    query.result = { ...fresh, currentDay: 31, activeToday: true, blockingCheckpoint: 30, checkpointNote: { afterDay: 30, status: "not_taken" } };
    await show();
    expect(screen.getByText("วันนี้เรียนแล้ว ทำแบบทดสอบประจำเดือนต่อได้เลย")).toBeInTheDocument();
    expect(screen.queryByText(/บทถัดไป/)).toBeNull();
  });

  it("not active today while blocked: no done line", async () => {
    query.result = { ...fresh, currentDay: 31, activeToday: false, blockingCheckpoint: 30, checkpointNote: { afterDay: 30, status: "not_taken" } };
    await show();
    expect(screen.queryByText(/วันนี้เรียนแล้ว/)).toBeNull();
  });
});
