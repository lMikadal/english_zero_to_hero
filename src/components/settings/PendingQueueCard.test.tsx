import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import type { HttpSink, SinkState } from "@/lib/offline/http-sink";
import { PendingQueueCard, sinceText } from "./PendingQueueCard";

function fakeSink(initial: Partial<SinkState> = {}) {
  let state: SinkState = { pending: 0, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, status: "idle", oldestAt: null, ...initial };
  const listeners = new Set<() => void>();
  const set = (next: Partial<SinkState>) => {
    state = { ...state, ...next };
    listeners.forEach((cb) => cb());
  };
  const discardAll = vi.fn(() => set({ pending: 0, pendingAttempts: 0, oldestAt: null }));
  const refreshWaiting = vi.fn(async () => {});
  const discardOthers = vi.fn((id: string) => set({ others: (state.others ?? []).filter((w) => w.id !== id) }));
  const sink = {
    getState: () => state,
    subscribe: (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb)),
    discardAll,
    refreshWaiting,
    discardOthers,
  } as Pick<HttpSink, "getState" | "subscribe" | "discardAll" | "refreshWaiting" | "discardOthers">;
  return { sink, set, discardAll, refreshWaiting, discardOthers };
}

const at = Date.UTC(2026, 11, 5, 3, 30); // 5 Dec 2026 10:30 in Bangkok

// /settings: the way out of a queue that never empties (docs/ARCHITECTURE.md 5.1). Absent while nothing waits.
describe("PendingQueueCard", () => {
  it("is absent when nothing is waiting", () => {
    const { container } = render(<PendingQueueCard sink={fakeSink().sink} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says how many items wait and since when, and offers the discard as a first step only", () => {
    render(<PendingQueueCard sink={fakeSink({ pending: 3, pendingAttempts: 3, oldestAt: at }).sink} />);
    const card = screen.getByRole("region", { name: "รายการที่รอส่ง" });
    expect(card).toHaveTextContent("มี 3 รายการที่ยังไม่ได้ส่งขึ้นเซิร์ฟเวอร์");
    expect(card).toHaveTextContent(`ค้างตั้งแต่ ${sinceText(at)}`);
    expect(screen.getByRole("button", { name: "ทิ้งรายการที่ค้างส่ง" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ยืนยัน/ })).toBeNull();
  });

  it("asks a second time, saying plainly the answers will not be saved, then discards; the card goes away", () => {
    const f = fakeSink({ pending: 2, pendingAttempts: 2, oldestAt: at });
    const confirm = vi.spyOn(window, "confirm");
    render(<PendingQueueCard sink={f.sink} />);
    fireEvent.click(screen.getByRole("button", { name: "ทิ้งรายการที่ค้างส่ง" }));
    expect(f.discardAll).not.toHaveBeenCalled();
    const warning = screen.getByText(/จะไม่ถูกบันทึก/);
    expect(warning).toHaveTextContent("ทั้ง 2 รายการจะไม่ถูกบันทึก และเอากลับมาไม่ได้");
    expect(warning).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "ยืนยัน ทิ้ง 2 รายการ" }));
    expect(f.discardAll).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("region")).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("cancel goes back to the first step without discarding", () => {
    const f = fakeSink({ pending: 1, pendingAttempts: 1, oldestAt: at });
    render(<PendingQueueCard sink={f.sink} />);
    fireEvent.click(screen.getByRole("button", { name: "ทิ้งรายการที่ค้างส่ง" }));
    fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));
    expect(f.discardAll).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "ทิ้งรายการที่ค้างส่ง" })).toHaveFocus();
  });

  it("follows the sink: the card goes when the queue empties by itself", () => {
    const f = fakeSink({ pending: 1, pendingAttempts: 1, oldestAt: at });
    render(<PendingQueueCard sink={f.sink} />);
    act(() => f.set({ pending: 0, pendingAttempts: 0, oldestAt: null }));
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("keeps Thai out of lang=en and every Latin text under lang=en, in both steps", () => {
    const { container } = render(<PendingQueueCard sink={fakeSink({ pending: 4, pendingAttempts: 4, oldestAt: at }).sink} />);
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "ทิ้งรายการที่ค้างส่ง" }));
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });

  // docs/plans/login-plan.md F.4 (PR 3): another learner's answers waiting on this device are told, never discarded here.
  it("another learner's waiting answers: says whose and how many, with no discard button for them", () => {
    render(<PendingQueueCard sink={fakeSink({ others: [{ id: "b2", name: "บี", count: 2 }] }).sink} />);
    const card = screen.getByRole("region", { name: "รายการที่รอส่ง" });
    expect(card).toHaveTextContent("มีคำตอบของ บี 2 รายการรอส่งในเครื่องนี้ จะส่งเมื่อ บี เข้าสู่ระบบในเครื่องนี้");
    expect(card).not.toHaveTextContent("ยังไม่ได้ส่งขึ้นเซิร์ฟเวอร์");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("own and others' together: the discard names only the learner's own count and leaves the others' notice", () => {
    const f = fakeSink({ pending: 3, pendingAttempts: 3, oldestAt: at, others: [{ id: "b2", name: "บี", count: 2 }, { id: "c3", name: "ซี", count: 1 }] });
    render(<PendingQueueCard sink={f.sink} />);
    expect(screen.getByText(/มีคำตอบของ ซี 1 รายการ/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ทิ้งรายการที่ค้างส่ง" }));
    fireEvent.click(screen.getByRole("button", { name: "ยืนยัน ทิ้ง 3 รายการ" }));
    expect(f.discardAll).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("region", { name: "รายการที่รอส่ง" })).toHaveTextContent("มีคำตอบของ บี 2 รายการรอส่งในเครื่องนี้");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("reads the waiting counts again when it mounts (another tab may have changed them)", () => {
    const f = fakeSink();
    render(<PendingQueueCard sink={f.sink} />);
    expect(f.refreshWaiting).toHaveBeenCalledTimes(1);
  });

  it("another learner with no name: a generic label", () => {
    render(<PendingQueueCard sink={fakeSink({ others: [{ id: "b2", name: "", count: 1 }] }).sink} />);
    expect(screen.getByRole("region", { name: "รายการที่รอส่ง" })).toHaveTextContent(
      "มีคำตอบของ ผู้เรียนอีกคน 1 รายการรอส่งในเครื่องนี้ จะส่งเมื่อ ผู้เรียนอีกคน เข้าสู่ระบบในเครื่องนี้",
    );
  });

  it("records nobody can read are never invisible: one quiet line, kept and not sent, no discard for them alone", () => {
    render(<PendingQueueCard sink={fakeSink({ unreadable: 2 }).sink} />);
    const line = screen.getByText(/อ่านไม่ได้/);
    expect(line).toHaveTextContent("มี 2 รายการที่อ่านไม่ได้ในเครื่องนี้ เก็บไว้ในเครื่องนี้ และจะไม่ถูกส่ง");
    expect(line).toHaveClass("text-muted");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("the server refused the answers as another learner's (401 wrong_learner): says they are kept and will be sent to the right person", () => {
    render(<PendingQueueCard sink={fakeSink({ pending: 2, pendingAttempts: 2, oldestAt: at, wrongLearner: true }).sink} />);
    expect(screen.getByRole("region", { name: "รายการที่รอส่ง" })).toHaveTextContent(
      "คำตอบที่รอส่งเป็นของผู้เรียนอีกคน เก็บไว้ในเครื่องนี้ และจะส่งเมื่อคนนั้นเข้าสู่ระบบในเครื่องนี้",
    );
  });

  // docs/plans/login-plan.md F.4, last row (PR 6): the only way to drop someone else's answers, for the owner only
  // (the owner removed that learner with make prod-user-remove, so they can never be sent)
  describe("another learner's answers: the owner may drop them, in two steps", () => {
    const fon = { id: "b2", name: "ฝน", count: 3 };

    it("a learner who is not the owner gets no button for someone else's answers", () => {
      render(<PendingQueueCard sink={fakeSink({ others: [fon] }).sink} isOwner={false} />);
      expect(screen.queryByRole("button")).toBeNull();
    });

    it("the owner: first step names the learner, the second says plainly they are gone for good, then only that learner's go", () => {
      const f = fakeSink({ others: [fon, { id: "c3", name: "มิ้นท์", count: 1 }] });
      render(<PendingQueueCard sink={f.sink} isOwner />);
      fireEvent.click(screen.getByRole("button", { name: "ทิ้งรายการของ ฝน" }));
      expect(f.discardOthers).not.toHaveBeenCalled();
      const warning = screen.getByText(/ส่งไม่ได้อีก/);
      expect(warning).toHaveTextContent("คำตอบของ ฝน 3 รายการจะไม่ถูกส่ง และเอากลับมาไม่ได้ ทิ้งเมื่อบัญชีของ ฝน ถูกลบแล้วเท่านั้น (ส่งไม่ได้อีก)");
      expect(warning).toHaveFocus();
      fireEvent.click(screen.getByRole("button", { name: "ยืนยัน ทิ้งรายการของ ฝน 3 รายการ" }));
      expect(f.discardOthers).toHaveBeenCalledWith("b2");
      expect(screen.queryByText(/มีคำตอบของ ฝน/)).toBeNull();
      expect(screen.getByText(/มีคำตอบของ มิ้นท์ 1 รายการ/)).toBeInTheDocument();
    });

    it("the owner can cancel the second step without dropping anything", () => {
      const f = fakeSink({ others: [fon] });
      render(<PendingQueueCard sink={f.sink} isOwner />);
      fireEvent.click(screen.getByRole("button", { name: "ทิ้งรายการของ ฝน" }));
      fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));
      expect(f.discardOthers).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "ทิ้งรายการของ ฝน" })).toBeInTheDocument();
    });
  });

  it("writes the time in Thai (Buddhist year)", () => {
    expect(sinceText(at)).toMatch(/ธ\.ค\. 2569/);
  });
});
