import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseSummary } from "@/db/queries/course-summary";
import Page, { dynamic } from "./page";

const query = vi.hoisted(() => ({ result: null as unknown as CourseSummary | Error }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/db/queries/course-summary", () => ({
  getCourseSummary: async () => {
    if (query.result instanceof Error) throw query.result;
    return query.result;
  },
}));

const fresh: CourseSummary = {
  startDate: "2026-12-07", finishedOn: null, courseComplete: false, lessonsDone: 0, totalLessons: 365, activeDays: 0, longestStreak: 0,
  averageScore: null, words: { known: 0, learned: 0 }, checkpoints: { passed: 0, sat: 0, total: 12 }, level: "preA1",
};
const partway: CourseSummary = {
  ...fresh, lessonsDone: 120, activeDays: 131, longestStreak: 40, averageScore: 0.879, words: { known: 610, learned: 1204 }, checkpoints: { passed: 3, sat: 4, total: 12 }, level: "A1",
};
const complete: CourseSummary = { ...partway, lessonsDone: 365, courseComplete: true, finishedOn: "2027-12-20", level: "B1", checkpoints: { passed: 12, sat: 12, total: 12 } };
const show = async () => render(await Page());
const value = (label: string) => screen.getByText(label).closest("div")!;

describe("course summary page", () => {
  beforeEach(() => {
    query.result = partway;
  });

  it("is rendered per request", () => expect(dynamic).toBe("force-dynamic"));

  it("part way: says it is the summary so far and shows every number with its unit", async () => {
    await show();
    expect(screen.getByRole("heading", { level: 1, name: "สรุปผลการเรียน" })).toBeInTheDocument();
    expect(screen.getByText(/สรุปถึงวันนี้/)).toBeInTheDocument();
    expect(value("บทเรียนที่จบ")).toHaveTextContent("120 / 365 บท");
    expect(value("วันที่เรียน")).toHaveTextContent("131 วัน");
    expect(value("สตรีคนานที่สุด")).toHaveTextContent("40 วัน");
    expect(value("คะแนนบทเรียนเฉลี่ย")).toHaveTextContent("87%");
    expect(value("คำที่เรียนแล้ว")).toHaveTextContent("1,204 คำ");
    expect(value("คำที่รู้จริง")).toHaveTextContent("610 คำ");
    expect(value("แบบทดสอบประจำเดือนที่ผ่าน")).toHaveTextContent("3 / 12 ครั้ง");
    expect(value("ระดับโดยประมาณ")).toHaveTextContent("A1");
    expect(value("เริ่มเรียน")).toHaveTextContent("2569");
    expect(screen.queryByText("เรียนจบ")).toBeNull();
    expect(screen.getByRole("link", { name: "กลับไปหน้าพัฒนาการ" })).toHaveAttribute("href", "/progress");
  });

  it("complete: congratulates and shows the finish date", async () => {
    query.result = complete;
    await show();
    expect(screen.getByText(/เรียนครบ 365 วันแล้ว/)).toBeInTheDocument();
    expect(screen.queryByText(/สรุปถึงวันนี้/)).toBeNull();
    expect(value("เรียนจบ")).toHaveTextContent("2570");
  });

  it("a new learner: no average yet, written as words not as 0%", async () => {
    query.result = fresh;
    await show();
    expect(value("คะแนนบทเรียนเฉลี่ย")).toHaveTextContent("ยังไม่มี");
    expect(value("ระดับโดยประมาณ")).toHaveTextContent("Pre-A1");
  });

  it.each([["part way", partway], ["complete", complete], ["new", fresh]] as const)("keeps Thai out of lang=en and Latin under lang=en (%s)", async (_n, state) => {
    query.result = state;
    const { container } = await show();
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });

  it("a database error shows the retry screen", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    query.result = new Error("db down");
    await show();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ลองใหม่" })).toHaveAttribute("href", "/progress/summary");
    error.mockRestore();
  });
});
