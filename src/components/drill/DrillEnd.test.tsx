import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DrillEnd, RetestEnd } from "./DrillEnd";

const TAG = "weakness:skill:listening";
const view = (pendingAttempts: number) => ({
  getState: () => ({ pending: pendingAttempts, pendingAttempts, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, status: "idle" as const }),
  subscribe: () => () => {},
});
const sink = view(0);
const answered = (right: number, total = 8) => Array.from({ length: total }, (_, i) => ({ score: i < right ? 1 : 0, state: "stored" as const }));

describe("DrillEnd", () => {
  it("shows the drill score and offers the retest", () => {
    render(<DrillEnd tag={TAG} answered={[{ score: 1, state: "stored" }, { score: 0, state: "stored" }, { score: null, state: "stored" }]} sink={sink} />);
    expect(screen.getByRole("heading", { name: "จบบทฝึกแล้ว" })).toBeInTheDocument();
    expect(screen.getByText("ตอบถูก 50% ของ 2 ข้อที่ตรวจได้")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ทำบททดสอบ" })).toHaveAttribute("href", "/weak-points/retest?w=weakness%3Askill%3Alistening");
    expect(screen.getByRole("link", { name: "กลับไปหน้าจุดอ่อน" })).toHaveAttribute("href", "/weak-points");
  });

  it("does not lead to the retest while answers are still waiting to be sent (the retest page counts stored answers)", () => {
    render(<DrillEnd tag={TAG} answered={[{ score: 1, state: "pending" }]} sink={view(1)} />);
    expect(screen.queryByRole("link", { name: "ทำบททดสอบ" })).toBeNull();
    expect(screen.getByText("ทำบททดสอบ").closest("[aria-disabled]")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/รอส่งคำตอบให้ครบก่อน/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "กลับไปหน้าจุดอ่อน" })).toBeInTheDocument();
  });
});

describe("RetestEnd", () => {
  const base = { tag: TAG, sink, today: "2026-06-15", priorPassOn: null, before: 0.4, earlier: [] };

  it("a pass: the score, the comparison with before and the next step (another day)", () => {
    render(<RetestEnd {...base} answered={answered(7)} />);
    expect(screen.getByRole("heading", { name: "ผ่านบททดสอบ" })).toBeInTheDocument();
    expect(screen.getByText("ตอบถูก 7 จาก 8 ข้อ (87%)")).toBeInTheDocument();
    expect(screen.getByText(/ก่อนฝึก/).closest("div")).toHaveTextContent("60%");
    expect(screen.getByText(/ทดสอบซ้ำอีกครั้งในวันอื่น/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "ฝึกอีกรอบ" })).not.toBeInTheDocument();
  });

  it("a second pass on another day: fixed", () => {
    render(<RetestEnd {...base} priorPassOn="2026-06-14" answered={answered(8)} />);
    expect(screen.getByText(/แก้ได้แล้ว/)).toBeInTheDocument();
  });

  it("a fail: practise again with a new set", () => {
    render(<RetestEnd {...base} answered={answered(6)} earlier={[0.5]} />);
    expect(screen.getByRole("heading", { name: "ยังไม่ผ่าน" })).toBeInTheDocument();
    expect(screen.getByText(/ครั้งก่อน/).closest("div")).toHaveTextContent("50%");
    expect(screen.getByRole("link", { name: "ฝึกอีกรอบ" })).toHaveAttribute("href", "/weak-points/drill?w=weakness%3Askill%3Alistening");
  });

  it("gives no verdict while an answer is still waiting to be sent", () => {
    const list = [...answered(7, 7), { score: 1, state: "pending" as const }];
    render(<RetestEnd {...base} sink={view(1)} answered={list} />);
    expect(screen.queryByRole("heading", { name: "ผ่านบททดสอบ" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "ยังไม่ผ่าน" })).toBeNull();
    expect(screen.getByText(/จะสรุปผลเมื่อส่งคำตอบครบ/)).toBeInTheDocument();
    expect(screen.queryByText(/แก้ได้แล้ว/)).toBeNull();
  });

  it("gives no verdict when the server refused an answer, and says so", () => {
    const list = [...answered(7, 7), { score: 1, state: "rejected" as const }];
    render(<RetestEnd {...base} priorPassOn="2026-06-14" answered={list} />);
    expect(screen.queryByRole("heading", { name: "ผ่านบททดสอบ" })).toBeNull();
    expect(screen.queryByText(/แก้ได้แล้ว/)).toBeNull();
    expect(screen.getByText(/ระบบไม่รับคำตอบ 1 ข้อ/)).toBeInTheDocument();
    expect(screen.getByText(/ทำคร่อมเที่ยงคืน/)).toBeInTheDocument(); // the usual cause is named
  });

  it("a fail with answers still in the queue: ฝึกอีกรอบ waits until they are sent", () => {
    render(<RetestEnd {...base} sink={view(2)} answered={answered(3)} />);
    expect(screen.queryByRole("link", { name: "ฝึกอีกรอบ" })).toBeNull();
  });
});
