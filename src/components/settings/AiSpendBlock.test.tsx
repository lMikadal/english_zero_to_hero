import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { cleanup, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { HouseholdSpendSummary, LearnerSpendSummary, FeatureSpend, MonthSpend } from "@/lib/ai/spend-summary";
import { AiSpendBlock } from "./AiSpendBlock";

const feature = (over: Partial<FeatureSpend> = {}): FeatureSpend => ({ costMicroUsd: 0, calls: 0, failedCalls: 0, unfinishedCalls: 0, ...over });
const month = (over: Partial<MonthSpend> = {}): MonthSpend => ({
  start: new Date("2026-11-30T17:00:00Z"),
  end: new Date("2026-12-31T17:00:00Z"),
  totalMicroUsd: 0,
  calls: 0,
  failedCalls: 0,
  unfinishedCalls: 0,
  writing: feature(),
  conversation: feature(),
  eval: feature(),
  ...over,
});
const summary = (over: Partial<HouseholdSpendSummary> = {}): HouseholdSpendSummary => ({
  view: "household",
  learners: [{ kind: "owner", name: "Pim", costMicroUsd: 420_000, writingCalls: 12, conversationCalls: 30 }],
  thisMonth: month({ totalMicroUsd: 420_000, writing: feature({ calls: 12 }), conversation: feature({ calls: 30 }) }),
  lastMonth: month({ totalMicroUsd: 1_200_000 }),
  capMicroUsd: null,
  leftMicroUsd: null,
  capReached: false,
  hasAnyCalls: true,
  ...over,
});

describe("AiSpendBlock", () => {
  it("one quiet region: this month, calls per feature, the cap line, last month and the estimate note", () => {
    render(<AiSpendBlock summary={summary()} />);
    const region = screen.getByRole("region", { name: "ค่าใช้จ่าย AI" });
    expect(region).toHaveTextContent("ใช้ไปเดือนนี้ $0.42");
    expect(region).toHaveTextContent("ตรวจงานเขียน 12 ครั้ง");
    expect(region).toHaveTextContent("คุยกับ AI 30 รอบ");
    expect(region).toHaveTextContent("ไม่ได้ตั้งวงเงินของแอป");
    expect(region).toHaveTextContent("วงเงินของบัญชีใน Claude Console ยังใช้ตามปกติ");
    expect(region).toHaveTextContent("เดือนที่แล้ว $1.20");
    expect(region).toHaveTextContent("ไม่ใช่ใบแจ้งหนี้");
    expect(region.querySelectorAll("button, a, input, svg, canvas")).toHaveLength(0);
  });

  it("no red, no green, no border anywhere while the cap is not reached", () => {
    const { container } = render(<AiSpendBlock summary={summary({ capMicroUsd: 2_000_000, leftMicroUsd: 1_580_000 })} />);
    expect(screen.getByText("วงเงินของแอป $2.00 เหลือ $1.58")).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/\b(text|bg|border)-(bad|good|hint)/);
    expect(container.innerHTML).not.toMatch(/\bborder\b/);
  });

  it("cap reached: the plain sentence in the hint colour, never the bad (red) token", () => {
    const { container } = render(<AiSpendBlock summary={summary({ thisMonth: month({ totalMicroUsd: 2_000_000 }), capMicroUsd: 2_000_000, leftMicroUsd: 0, capReached: true })} />);
    const reached = screen.getByText("ถึงวงเงินเดือนนี้แล้ว");
    expect(reached.className).toContain("text-hint-fg");
    expect(container.innerHTML).not.toMatch(/-bad/);
  });

  it("unfinished calls: one quiet line, no colour", () => {
    render(<AiSpendBlock summary={summary({ thisMonth: month({ unfinishedCalls: 1, writing: feature({ calls: 1, unfinishedCalls: 1 }) }) })} />);
    const line = screen.getByText("ยังไม่รู้ผล 1 ครั้ง (นับที่ราคาสูงสุด)");
    expect(line.className).not.toMatch(/hint|bad|good/);
  });

  it("the database could not be read: one line, nothing else", () => {
    render(<AiSpendBlock summary="unavailable" />);
    const region = screen.getByRole("region", { name: "ค่าใช้จ่าย AI" });
    expect(region).toHaveTextContent(/^อ่านยอดใช้ AI ไม่ได้ในตอนนี้ ลองเปิดหน้านี้ใหม่$/);
  });

  it("the owner of one learner: no per-learner list (reads as before login)", () => {
    render(<AiSpendBlock summary={summary()} />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText(/^Pim/)).toBeNull();
  });

  it("the owner of two learners: the household total and one quiet list item per learner", () => {
    const s = summary({
      learners: [
        { kind: "owner", name: "Pim", costMicroUsd: 300_000, writingCalls: 10, conversationCalls: 20 },
        { kind: "learner", name: "พลอย", costMicroUsd: 120_000, writingCalls: 2, conversationCalls: 10 },
      ],
    });
    const { container } = render(<AiSpendBlock summary={s} />);
    const region = screen.getByRole("region", { name: "ค่าใช้จ่าย AI" });
    expect(region).toHaveTextContent("ทั้งบ้านใช้ไปเดือนนี้ $0.42");
    const list = screen.getByRole("list", { name: "ยอดของแต่ละคน" });
    expect([...list.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "Pim: $0.30, ตรวจงานเขียน 10 ครั้ง, คุยกับ AI 20 รอบ",
      "พลอย: $0.12, ตรวจงานเขียน 2 ครั้ง, คุยกับ AI 10 รอบ",
    ]);
    expect(region).not.toHaveTextContent("ตรวจงานเขียน 12 ครั้ง");
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
    expect(container.innerHTML).not.toMatch(/\bborder\b/);
  });

  it("a learner who is not the owner: their own figures and the shared-cap line, no list", () => {
    const own: LearnerSpendSummary = { view: "learner", thisMonth: month({ totalMicroUsd: 30_000, conversation: feature({ calls: 4 }) }), lastMonth: month(), capSet: true, capReached: false, hasAnyCalls: true };
    const { container } = render(<AiSpendBlock summary={own} />);
    const region = screen.getByRole("region", { name: "ค่าใช้จ่าย AI" });
    expect(region).toHaveTextContent("คุณใช้ไปเดือนนี้ $0.03");
    expect(region).toHaveTextContent("วงเงินของแอปใช้ร่วมกันทั้งบ้าน");
    expect(screen.queryByRole("list")).toBeNull();
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
    cleanup();
    render(<AiSpendBlock summary={{ ...own, capReached: true }} />);
    expect(screen.getByText("ถึงวงเงินเดือนนี้แล้ว").className).toContain("text-hint-fg");
  });

  it("keeps Thai out of lang=en and every Latin word (AI, Claude Console, token) under lang=en", () => {
    for (const s of [summary(), summary({ thisMonth: month({ eval: feature({ calls: 85 }) }) }), "unavailable" as const]) {
      const { container, unmount } = render(<AiSpendBlock summary={s} />);
      expect(missingLangEn(container)).toEqual([]);
      expect(thaiUnderEn(container)).toEqual([]);
      unmount();
    }
  });
});
