import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DrillEnd, RetestEnd } from "./DrillEnd";

const TAG = "weakness:skill:listening";
const sink = { getState: () => ({ pending: 0, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, status: "idle" as const }), subscribe: () => () => {} };
const answered = (right: number, total = 8) => Array.from({ length: total }, (_, i) => ({ score: i < right ? 1 : 0 }));

describe("DrillEnd", () => {
  it("shows the drill score and offers the retest", () => {
    render(<DrillEnd tag={TAG} answered={[{ score: 1 }, { score: 0 }, { score: null }]} sink={sink} />);
    expect(screen.getByRole("heading", { name: "จบบทฝึกแล้ว" })).toBeInTheDocument();
    expect(screen.getByText("ตอบถูก 1 จาก 2 ข้อที่ตรวจได้")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ทำบททดสอบ" })).toHaveAttribute("href", "/weak-points/retest?w=weakness%3Askill%3Alistening");
    expect(screen.getByRole("link", { name: "กลับไปหน้าจุดอ่อน" })).toHaveAttribute("href", "/weak-points");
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
});
