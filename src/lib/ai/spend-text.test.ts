import { describe, expect, it } from "vitest";
import type { HouseholdSpendSummary, LearnerSpend, LearnerSpendSummary, FeatureSpend, MonthSpend } from "./spend-summary";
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
const OWNER_ONLY: LearnerSpend[] = [{ kind: "owner", name: "Pim", costMicroUsd: 0, writingCalls: 0, conversationCalls: 0 }];
// the owner's view of a household of one learner (today): it must read exactly as before login
const summary = (over: Partial<HouseholdSpendSummary> = {}): HouseholdSpendSummary => ({
  view: "household",
  thisMonth: month(),
  lastMonth: month(),
  capMicroUsd: null,
  leftMicroUsd: null,
  capReached: false,
  hasAnyCalls: true,
  learners: OWNER_ONLY,
  ...over,
});
const ownView = (over: Partial<LearnerSpendSummary> = {}): LearnerSpendSummary => ({
  view: "learner",
  thisMonth: month(),
  lastMonth: month(),
  capSet: false,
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

describe("aiSpendText: the owner of a household (login plan G)", () => {
  it("one learner: no list, the lines of before login", () => {
    const t = aiSpendText(summary({ thisMonth: month({ totalMicroUsd: 420_000, writing: feature({ calls: 12 }), conversation: feature({ calls: 30 }) }) }));
    expect(t.learners).toEqual([]);
    expect(t.total).toBe("ใช้ไปเดือนนี้ $0.42");
    expect(t.features).toEqual(["ตรวจงานเขียน 12 ครั้ง", "คุยกับ AI 30 รอบ"]);
  });

  const two: LearnerSpend[] = [
    { kind: "owner", name: "Pim", costMicroUsd: 30_001, writingCalls: 1, conversationCalls: 1 },
    { kind: "learner", name: "พลอย", costMicroUsd: 0, writingCalls: 0, conversationCalls: 0 },
  ];

  it("two learners: the household total, one line per learner (spend rounded up), the household's last month; the cap line as before", () => {
    const t = aiSpendText(
      summary({
        thisMonth: month({ totalMicroUsd: 30_001, writing: feature({ calls: 1 }), conversation: feature({ calls: 1 }) }),
        lastMonth: month({ totalMicroUsd: 1_200_000 }),
        capMicroUsd: 2_000_000,
        leftMicroUsd: 1_969_999,
        learners: two,
      }),
    );
    expect(t.total).toBe("ทั้งบ้านใช้ไปเดือนนี้ $0.04");
    expect(t.features).toEqual([]);
    expect(t.learners).toEqual(["Pim: $0.04, ตรวจงานเขียน 1 ครั้ง, คุยกับ AI 1 รอบ", "พลอย: $0.00, ตรวจงานเขียน 0 ครั้ง, คุยกับ AI 0 รอบ"]);
    expect(t.cap).toBe("วงเงินของแอป $2.00 เหลือ $1.96");
    expect(t.lastMonth).toBe("เดือนที่แล้วทั้งบ้าน $1.20");
  });

  it("removed learners are one group; the eval has its own line; a learner without a name is named plainly", () => {
    const t = aiSpendText(
      summary({
        thisMonth: month({ eval: feature({ calls: 85, costMicroUsd: 305_000 }) }),
        learners: [
          { kind: "owner", name: "Pim", costMicroUsd: 0, writingCalls: 0, conversationCalls: 0 },
          { kind: "learner", name: "", costMicroUsd: 5, writingCalls: 1, conversationCalls: 0 },
          { kind: "removed", name: "", costMicroUsd: 20_000, writingCalls: 2, conversationCalls: 3 },
        ],
      }),
    );
    expect(t.learners).toEqual([
      "Pim: $0.00, ตรวจงานเขียน 0 ครั้ง, คุยกับ AI 0 รอบ",
      "ผู้เรียนที่ไม่มีชื่อ: น้อยกว่า $0.01, ตรวจงานเขียน 1 ครั้ง, คุยกับ AI 0 รอบ",
      "ผู้เรียนที่ลบแล้ว: $0.02, ตรวจงานเขียน 2 ครั้ง, คุยกับ AI 3 รอบ",
      "ทดสอบเทียบโมเดล: $0.31, 85 ครั้ง",
    ]);
  });

  it("the owner alone plus rows of a removed learner: the list is shown (the total is not all the owner's)", () => {
    const t = aiSpendText(summary({ learners: [...OWNER_ONLY, { kind: "removed", name: "", costMicroUsd: 1, writingCalls: 1, conversationCalls: 0 }] }));
    expect(t.learners).toHaveLength(2);
    expect(t.total).toMatch(/^ทั้งบ้านใช้ไปเดือนนี้ /);
  });

  it("cap reached with two learners: the same cap-reached text", () => {
    const t = aiSpendText(summary({ learners: two, thisMonth: month({ totalMicroUsd: 2_000_000 }), capMicroUsd: 2_000_000, leftMicroUsd: 0, capReached: true }));
    expect(t.cap).toBe("วงเงินของแอป $2.00");
    expect(t.capNote).toEqual({ text: "ถึงวงเงินเดือนนี้แล้ว", tone: "hint" });
  });
});

describe("aiSpendText: a learner who is not the owner (own figures, the cap shared without its amount)", () => {
  it("their own spend and calls, their own last month, no list", () => {
    const t = aiSpendText(ownView({ thisMonth: month({ totalMicroUsd: 30_000, writing: feature({ calls: 2, failedCalls: 1 }), conversation: feature({ calls: 4 }) }), lastMonth: month({ totalMicroUsd: 800 }) }));
    expect(t.total).toBe("คุณใช้ไปเดือนนี้ $0.03");
    expect(t.features).toEqual(["ตรวจงานเขียน 2 ครั้ง (ไม่สำเร็จ 1)", "คุยกับ AI 4 รอบ"]);
    expect(t.learners).toEqual([]);
    expect(t.lastMonth).toBe("เดือนที่แล้วคุณใช้ น้อยกว่า $0.01");
    expect(t.note).toBe("เป็นยอดที่แอปประมาณเองจากจำนวน token ไม่ใช่ใบแจ้งหนี้ การเรียกที่ยังไม่จบหรือไม่รู้ผลนับที่ราคาสูงสุด จึงอาจสูงกว่าจริง");
  });

  it("a cap is set: one neutral line that it is shared by the household, with no amount", () => {
    const t = aiSpendText(ownView({ capSet: true }));
    expect(t.cap).toBe("วงเงินของแอปใช้ร่วมกันทั้งบ้าน");
    expect(t.capNote).toBeNull();
    expect(JSON.stringify(t)).not.toMatch(/เหลือ \$/);
  });

  it("the shared cap is reached: the same cap-reached text as the owner's", () => {
    const t = aiSpendText(ownView({ capSet: true, capReached: true }));
    expect(t.cap).toBe("วงเงินของแอปใช้ร่วมกันทั้งบ้าน");
    expect(t.capNote).toEqual({ text: "ถึงวงเงินเดือนนี้แล้ว", tone: "hint" });
  });

  it("no app cap: says so, without the owner's Console hint", () => {
    const t = aiSpendText(ownView());
    expect(t.cap).toBe("ไม่ได้ตั้งวงเงินของแอป");
    expect(t.capNote).toBeNull();
  });
});
