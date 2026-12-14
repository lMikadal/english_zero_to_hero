import { describe, expect, it } from "vitest";
import type { AiSpendSummary, FeatureSpend, MonthSpend } from "./spend-summary";
import { aiSpendText, formatUsd } from "./spend-text";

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
const summary = (over: Partial<AiSpendSummary> = {}): AiSpendSummary => ({
  thisMonth: month(),
  lastMonth: month(),
  capMicroUsd: null,
  leftMicroUsd: null,
  capReached: false,
  hasAnyCalls: true,
  ...over,
});

describe("formatUsd (never micro units)", () => {
  it("zero is $0.00", () => {
    expect(formatUsd(0)).toBe("$0.00");
  });
  it("anything above zero and under one cent says so instead of rounding to $0.00", () => {
    expect(formatUsd(1)).toBe("น้อยกว่า $0.01");
    expect(formatUsd(9_999)).toBe("น้อยกว่า $0.01");
    expect(formatUsd(9_999, "down")).toBe("น้อยกว่า $0.01");
  });
  it("from one cent: two decimals, spend rounded up (never shown lower than recorded), what is left rounded down", () => {
    expect(formatUsd(10_000)).toBe("$0.01");
    expect(formatUsd(10_001)).toBe("$0.02");
    expect(formatUsd(10_001, "down")).toBe("$0.01");
    expect(formatUsd(1_995_001)).toBe("$2.00");
    expect(formatUsd(1_995_001, "down")).toBe("$1.99");
    expect(formatUsd(2_000_000)).toBe("$2.00");
  });
  it("thousands get a separator", () => {
    expect(formatUsd(1_167_298_600)).toBe("$1,167.30");
  });
});

describe("aiSpendText", () => {
  it("this month, calls per feature in Thai, last month, the estimate note; eval only when it has rows", () => {
    const t = aiSpendText(
      summary({
        thisMonth: month({ totalMicroUsd: 420_000, writing: feature({ calls: 12 }), conversation: feature({ calls: 30 }) }),
        lastMonth: month({ totalMicroUsd: 1_200_000 }),
      }),
    );
    expect(t.total).toBe("ใช้ไปเดือนนี้ $0.42");
    expect(t.features).toEqual(["ตรวจงานเขียน 12 ครั้ง", "คุยกับ AI 30 รอบ"]);
    expect(t.lastMonth).toBe("เดือนที่แล้ว $1.20");
    expect(t.note).toBe("เป็นยอดที่แอปประมาณเองจากจำนวน token ไม่ใช่ใบแจ้งหนี้ การเรียกที่ยังไม่จบหรือไม่รู้ผลนับที่ราคาสูงสุด จึงอาจสูงกว่าจริง");
  });

  it("zero calls still show both features; failed calls are named; eval rows get their own line", () => {
    const t = aiSpendText(summary({ thisMonth: month({ writing: feature({ calls: 3, failedCalls: 1 }), eval: feature({ calls: 85, costMicroUsd: 30_500 }) }) }));
    expect(t.features).toEqual(["ตรวจงานเขียน 3 ครั้ง (ไม่สำเร็จ 1)", "คุยกับ AI 0 รอบ", "ทดสอบเทียบโมเดล 85 ครั้ง"]);
  });

  it("no app cap: says so, with a neutral hint about the Console limit", () => {
    const t = aiSpendText(summary());
    expect(t.cap).toBe("ไม่ได้ตั้งวงเงินของแอป");
    expect(t.capNote).toEqual({ text: "วงเงินของบัญชีใน Claude Console ยังใช้ตามปกติ", tone: "muted" });
  });

  it("app cap set: the cap and what is left", () => {
    const t = aiSpendText(summary({ thisMonth: month({ totalMicroUsd: 420_000 }), capMicroUsd: 2_000_000, leftMicroUsd: 1_580_000 }));
    expect(t.cap).toBe("วงเงินของแอป $2.00 เหลือ $1.58");
    expect(t.capNote).toBeNull();
  });

  it("cap reached: the plain sentence, flagged for the warning colour", () => {
    const t = aiSpendText(summary({ thisMonth: month({ totalMicroUsd: 2_000_000 }), capMicroUsd: 2_000_000, leftMicroUsd: 0, capReached: true }));
    expect(t.cap).toBe("วงเงินของแอป $2.00");
    expect(t.capNote).toEqual({ text: "ถึงวงเงินเดือนนี้แล้ว", tone: "hint" });
  });

  it("tiny amounts never show micro units", () => {
    const t = aiSpendText(summary({ thisMonth: month({ totalMicroUsd: 350 }), lastMonth: month({ totalMicroUsd: 0 }), capMicroUsd: 2_000_000, leftMicroUsd: 1_999_650 }));
    expect(t.total).toBe("ใช้ไปเดือนนี้ น้อยกว่า $0.01");
    expect(t.lastMonth).toBe("เดือนที่แล้ว $0.00");
    expect(t.cap).toBe("วงเงินของแอป $2.00 เหลือ $1.99");
    expect(JSON.stringify(t)).not.toMatch(/micro|µ|350/);
  });

  it("the cap is shown rounded down to the cent, like what is left", () => {
    const t = aiSpendText(summary({ capMicroUsd: 2_009_999, leftMicroUsd: 2_009_999 }));
    expect(t.cap).toBe("วงเงินของแอป $2.00 เหลือ $2.00");
    const reached = aiSpendText(summary({ thisMonth: month({ totalMicroUsd: 2_009_999 }), capMicroUsd: 2_009_999, leftMicroUsd: 0, capReached: true }));
    expect(reached.cap).toBe("วงเงินของแอป $2.00");
  });

  it("less than a cent left (but not reached): เหลือไม่ถึง $0.01", () => {
    const t = aiSpendText(summary({ thisMonth: month({ totalMicroUsd: 1_995_001 }), capMicroUsd: 2_000_000, leftMicroUsd: 4_999 }));
    expect(t.cap).toBe("วงเงินของแอป $2.00 เหลือไม่ถึง $0.01");
  });

  it("unfinished calls get one quiet line; none = no line", () => {
    expect(aiSpendText(summary()).unfinished).toBeNull();
    const t = aiSpendText(summary({ thisMonth: month({ unfinishedCalls: 2, conversation: feature({ calls: 2, unfinishedCalls: 2 }) }) }));
    expect(t.unfinished).toBe("ยังไม่รู้ผล 2 ครั้ง (นับที่ราคาสูงสุด)");
  });
});
