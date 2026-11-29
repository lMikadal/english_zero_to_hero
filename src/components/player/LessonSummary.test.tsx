import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { smallTargets } from "@/components/exercises/touch-target-check";
import { LessonSummary, planText, thaiDate } from "./LessonSummary";

const WORDS = [
  { id: "v-hello", word: "hello", th: "สวัสดี" }, { id: "v-name", word: "name", th: "ชื่อ" }, { id: "v-cat", word: "cat", th: "แมว" }, { id: "v-meet", word: "meet", th: "พบ" }, { id: "v-nice", word: "nice", th: "ดี" },
];
const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `v-word${i + 1}`, word: `word${i + 1}`, th: `คำที่ ${i + 1}` }));
const ON_TRACK = { status: "on_track", daysBehind: -1, projectedFinish: "2027-11-24" } as const;
const SUMMARY = { wordsLearned: 185, plan: ON_TRACK };

describe("LessonSummary", () => {
  it("online: a heading, the words learned so far (the home page's label and number) and the plan line", () => {
    render(<LessonSummary words={WORDS} summary={SUMMARY} />);
    expect(screen.getByRole("heading", { level: 2, name: "สรุปวันนี้" })).toBeInTheDocument();
    expect(screen.getByText("คำที่เรียนแล้ว")).toBeInTheDocument();
    expect(screen.getByText("185 คำ")).toBeInTheDocument();
    expect(screen.getByText("แผน 365 วัน")).toBeInTheDocument();
    expect(screen.getByText("ทันแผน")).toBeInTheDocument();
  });

  it("the new words are a collapsed list that says how many there are; opening it shows English with its Thai meaning", async () => {
    render(<LessonSummary words={WORDS} summary={SUMMARY} />);
    const toggle = screen.getByText("คำใหม่วันนี้ (5)");
    const details = toggle.closest("details")!;
    expect(details.open).toBe(false);
    await userEvent.click(toggle);
    expect(details.open).toBe(true);
    const items = within(screen.getByRole("list", { name: "คำใหม่วันนี้" })).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(["helloสวัสดี", "nameชื่อ", "catแมว", "meetพบ", "niceดี"]);
  });

  it("queued offline (no server answer): only the list, no number, no plan, nothing that waits", () => {
    render(<LessonSummary words={WORDS} summary={null} />);
    expect(screen.getByText("คำใหม่วันนี้ (5)")).toBeInTheDocument();
    expect(screen.queryByText("คำที่เรียนแล้ว")).toBeNull();
    expect(screen.queryByText("แผน 365 วัน")).toBeNull();
    expect(screen.queryByText(/กำลัง|…/)).toBeNull();
  });

  it("a review or challenge day (no new words): the numbers only, no empty list", () => {
    render(<LessonSummary words={[]} summary={SUMMARY} />);
    expect(screen.getByText("185 คำ")).toBeInTheDocument();
    expect(screen.queryByText(/คำใหม่วันนี้/)).toBeNull();
    expect(screen.queryByRole("list", { name: "คำใหม่วันนี้" })).toBeNull();
  });

  it("nothing to say (no new words and no server answer): renders nothing", () => {
    const { container } = render(<LessonSummary words={[]} summary={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("a long list is cut at 12 and says how many more there are; the count in the label is the real one", async () => {
    render(<LessonSummary words={many(15)} summary={SUMMARY} />);
    await userEvent.click(screen.getByText("คำใหม่วันนี้ (15)"));
    expect(within(screen.getByRole("list", { name: "คำใหม่วันนี้" })).getAllByRole("listitem")).toHaveLength(12);
    expect(screen.getByText("และอีก 3 คำ")).toBeInTheDocument();
  });

  it("two vocabulary entries spelled the same (a noun and a verb) are both listed: rows are keyed by vocab id, not by spelling", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const twins = [{ id: "v-drink-n", word: "drink", th: "เครื่องดื่ม" }, { id: "v-drink-v", word: "drink", th: "ดื่ม" }];
      render(<LessonSummary words={twins} summary={null} />);
      await userEvent.click(screen.getByText("คำใหม่วันนี้ (2)"));
      const items = within(screen.getByRole("list", { name: "คำใหม่วันนี้" })).getAllByRole("listitem");
      expect(items.map((li) => li.textContent)).toEqual(["drinkเครื่องดื่ม", "drinkดื่ม"]);
      expect(errors.mock.calls.filter((c) => String(c[0]).includes("same key"))).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });

  it("12 words (the most a lesson has today) are all shown, with no 'more' line", async () => {
    render(<LessonSummary words={many(12)} summary={SUMMARY} />);
    await userEvent.click(screen.getByText("คำใหม่วันนี้ (12)"));
    expect(within(screen.getByRole("list", { name: "คำใหม่วันนี้" })).getAllByRole("listitem")).toHaveLength(12);
    expect(screen.queryByText(/และอีก/)).toBeNull();
  });

  it("the server answered without a plan (it could not be computed): the number without a plan line", () => {
    render(<LessonSummary words={WORDS} summary={{ wordsLearned: 5, plan: null }} />);
    expect(screen.getByText("5 คำ")).toBeInTheDocument();
    expect(screen.queryByText("แผน 365 วัน")).toBeNull();
  });

  it("layout B (grid): the same content, the list open from the start", () => {
    render(<LessonSummary words={WORDS} summary={SUMMARY} layout="grid" />);
    expect(screen.getByText("คำใหม่วันนี้ (5)").closest("details")!.open).toBe(true);
    expect(within(screen.getByRole("list", { name: "คำใหม่วันนี้" })).getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("185 คำ")).toBeInTheDocument();
  });

  it("language marks and touch targets: English words are lang=en, Thai is not, the expand control is big enough", async () => {
    const { container } = render(<LessonSummary words={WORDS} summary={SUMMARY} />);
    await userEvent.click(screen.getByText("คำใหม่วันนี้ (5)"));
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
    expect(smallTargets(container)).toEqual([]);
    expect(screen.getByText("คำใหม่วันนี้ (5)").closest("summary")!.className).toMatch(/min-h-11/);
  });
});

describe("planText (the three states of docs/PROGRESS.md section 5)", () => {
  it("on track", () => expect(planText(ON_TRACK)).toBe("ทันแผน"));
  it("slightly behind: 1-3 days, with the number", () => expect(planText({ status: "slightly_behind", daysBehind: 2, projectedFinish: "2027-12-01" })).toBe("ช้าเล็กน้อย 2 วัน"));
  it("behind: the number of days and the projected finish date", () =>
    expect(planText({ status: "behind", daysBehind: 19, projectedFinish: "2028-03-12" })).toBe("ช้ากว่าแผน 19 วัน · คาดว่าจบ 12 มี.ค. 2571"));
  it("behind with no projection", () => expect(planText({ status: "behind", daysBehind: 30, projectedFinish: null })).toBe("ช้ากว่าแผน 30 วัน · ยังคำนวณวันจบไม่ได้"));
});

describe("thaiDate", () => {
  it("a calendar date in Thai, Buddhist year, whatever the machine's zone", () => {
    expect(thaiDate("2028-03-12")).toBe("12 มี.ค. 2571");
    expect(thaiDate("2027-01-01")).toBe("1 ม.ค. 2570");
    expect(thaiDate("2027-12-31")).toBe("31 ธ.ค. 2570");
  });
});
