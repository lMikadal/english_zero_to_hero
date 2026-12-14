import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { HttpSink, SinkState } from "@/lib/offline/http-sink";
import { UnsavedGuard, UnsavedNote } from "./UnsavedNote";

function fakeSink(initial: Partial<SinkState> = {}) {
  let state: SinkState = { pending: 0, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, status: "idle", ...initial };
  const listeners = new Set<() => void>();
  const sink = {
    getState: () => state,
    subscribe: (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
  } as Pick<HttpSink, "getState" | "subscribe">;
  return { sink, set(next: Partial<SinkState>) { state = { ...state, ...next }; listeners.forEach((cb) => cb()); }, listeners };
}

const fire = () => {
  const e = new Event("beforeunload", { cancelable: true }) as BeforeUnloadEvent;
  window.dispatchEvent(e);
  return e;
};

describe("UnsavedNote", () => {
  it("shows nothing when everything is saved", () => {
    const { sink } = fakeSink();
    const { container } = render(<UnsavedNote sink={sink} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows how many answers are not saved yet, and follows the sink", () => {
    const f = fakeSink({ pending: 3, pendingAttempts: 3 });
    render(<UnsavedNote sink={f.sink} />);
    expect(screen.getByRole("status")).toHaveTextContent("มีคำตอบ 3 ข้อที่ยังไม่ได้บันทึก อย่าปิดหน้านี้");
    act(() => f.set({ pending: 0, pendingAttempts: 0 }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says so when only the lesson result is waiting", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 1, pendingAttempts: 0 }).sink} />);
    expect(screen.getByRole("status")).toHaveTextContent("ยังไม่ได้บันทึก อย่าปิดหน้านี้");
  });

  it("says it is the vocabulary reviews, not the lesson result, when only reviews are waiting", () => {
    const f = fakeSink({ pending: 3, pendingAttempts: 0, pendingReviews: 3 });
    render(<UnsavedNote sink={f.sink} />);
    const note = screen.getByRole("status");
    expect(note).toHaveTextContent("มีผลการทวนคำศัพท์ 3 ใบที่ยังไม่ได้บันทึก อย่าปิดหน้านี้");
    expect(note).not.toHaveTextContent("บทเรียน");
  });

  it("on any page, a lone waiting review completion uses the review wording, taken from the sink state", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 1, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 1 }).sink} />);
    const note = screen.getByRole("status");
    expect(note).toHaveTextContent("มีผลการทวนคำศัพท์ที่ยังไม่ได้บันทึก อย่าปิดหน้านี้");
    expect(note).not.toHaveTextContent("บทเรียน");
  });

  it("a lesson completion waiting next to a review completion keeps the generic wording only for the lesson", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 2, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 1 }).sink} />);
    expect(screen.getByRole("status")).toHaveTextContent("มีผลบทเรียนที่ยังไม่ได้บันทึก");
  });

  it("a lone waiting lesson completion uses the lesson wording", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 1, pendingAttempts: 0, pendingReviews: 0 }).sink} />);
    expect(screen.getByRole("status")).toHaveTextContent("มีผลบทเรียนที่ยังไม่ได้บันทึก");
  });

  it("asks the browser to confirm leaving only while something is pending (no alert/confirm)", () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const confirm = vi.spyOn(window, "confirm").mockImplementation(() => true);
    const f = fakeSink({ pending: 2, pendingAttempts: 2 });
    render(<UnsavedNote sink={f.sink} />);
    const e = fire();
    expect(e.defaultPrevented).toBe(true);
    act(() => f.set({ pending: 0, pendingAttempts: 0 }));
    expect(fire().defaultPrevented).toBe(false);
    expect(alert).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    alert.mockRestore();
    confirm.mockRestore();
  });

  it("removes the handler and the subscription on unmount", () => {
    const f = fakeSink({ pending: 1, pendingAttempts: 1 });
    const view = render(<UnsavedNote sink={f.sink} />);
    view.unmount();
    expect(f.listeners.size).toBe(0);
    expect(fire().defaultPrevented).toBe(false);
  });
});

describe("UnsavedGuard", () => {
  it("only guards: renders nothing but still warns before unload", () => {
    const { container } = render(<UnsavedGuard sink={fakeSink({ pending: 1, pendingAttempts: 1 }).sink} />);
    expect(container).toBeEmptyDOMElement();
    expect(fire().defaultPrevented).toBe(true);
  });
});

describe("UnsavedNote: a bonus-word batch waiting alone", () => {
  it("is named as bonus words, not as a lesson", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 1, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 1 }).sink} />);
    expect(screen.getByRole("status")).toHaveTextContent("มีคำเสริมที่เรียนแล้วยังไม่ได้บันทึก อย่าปิดหน้านี้");
  });
});

// With a working store (IndexedDB) the queue survives closing the app (docs/ARCHITECTURE.md 5.1): nothing is lost, so
// there is no leave prompt and the note says the answers are kept on this device. The "lost" wording and the prompt stay
// only for a sink whose store does not work (`durable` false or missing).
describe("UnsavedNote: the queue is kept on this device", () => {
  const kept = "เก็บไว้ในเครื่องนี้แล้ว จะส่งให้เองเมื่อกลับมาออนไลน์";
  const cases: [string, Partial<SinkState>, string][] = [
    ["answers", { pending: 3, pendingAttempts: 3 }, `มีคำตอบ 3 ข้อที่ยังไม่ได้ส่ง ${kept}`],
    ["reviews", { pending: 2, pendingReviews: 2 }, `มีผลการทวนคำศัพท์ 2 ใบที่ยังไม่ได้ส่ง ${kept}`],
    ["a review completion", { pending: 1, pendingReviewCompletions: 1 }, `มีผลการทวนคำศัพท์ที่ยังไม่ได้ส่ง ${kept}`],
    ["a bonus batch", { pending: 1, pendingBonus: 1 }, `มีคำเสริมที่เรียนแล้วยังไม่ได้ส่ง ${kept}`],
    ["a lesson completion", { pending: 1 }, `มีผลบทเรียนที่ยังไม่ได้ส่ง ${kept}`],
  ];
  for (const [name, state, text] of cases) {
    it(`${name}: says it is kept and will be sent, never "do not close"`, () => {
      render(<UnsavedNote sink={fakeSink({ ...state, durable: true }).sink} />);
      const note = screen.getByRole("status");
      expect(note).toHaveTextContent(text);
      expect(note).not.toHaveTextContent("อย่าปิดหน้านี้");
    });
  }

  it("does not ask to confirm leaving while the store works, and asks again once it stops working", () => {
    const f = fakeSink({ pending: 2, pendingAttempts: 2, durable: true });
    render(<UnsavedNote sink={f.sink} />);
    expect(fire().defaultPrevented).toBe(false);
    act(() => f.set({ durable: false }));
    expect(fire().defaultPrevented).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent("มีคำตอบ 2 ข้อที่ยังไม่ได้บันทึก อย่าปิดหน้านี้");
  });

  it("UnsavedGuard does not prompt either while the store works", () => {
    render(<UnsavedGuard sink={fakeSink({ pending: 1, pendingAttempts: 1, durable: true }).sink} />);
    expect(fire().defaultPrevented).toBe(false);
  });
});

// Review item 1: with the real sink, "kept" is said (and the prompt dropped) only once the write has finished.
describe("UnsavedNote with a real sink whose write is still pending", () => {
  it("keeps the prompt and the old wording until the write has finished", async () => {
    const { createHttpSink } = await import("@/lib/offline/http-sink");
    const held: (() => void)[] = [];
    const store = {
      load: async () => [],
      put: () => new Promise<void>((resolve) => held.push(resolve)),
      remove: async () => {},
      clearLearner: async () => {},
    };
    const sink = createHttpSink({ store, fetch: () => Promise.reject(new TypeError("offline")), eventTarget: null });
    await act(async () => {});
    render(<UnsavedNote sink={sink} />);
    act(() => sink.sendAttempt({
      id: "00000000-0000-4000-8000-000000000001", exerciseId: "d001-read-01", sessionId: "00000000-0000-4000-8000-000000009999",
      source: "lesson", attemptNo: 1, answer: { kind: "choices", selected: [0] }, createdAt: "2026-11-25T10:00:00.000Z",
    }));
    expect(screen.getByRole("status")).toHaveTextContent("มีคำตอบ 1 ข้อที่ยังไม่ได้บันทึก อย่าปิดหน้านี้");
    expect(fire().defaultPrevented).toBe(true);
    await act(async () => held.splice(0).forEach((r) => r()));
    expect(screen.getByRole("status")).toHaveTextContent("มีคำตอบ 1 ข้อที่ยังไม่ได้ส่ง เก็บไว้ในเครื่องนี้แล้ว");
    expect(fire().defaultPrevented).toBe(false);
    sink.dispose();
  });
});

describe("UnsavedNote: a check-in or jigsaw pieces waiting", () => {
  it("a check-in alone is named as a check-in", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 1, pendingCheckIns: 1, pendingPieces: 0, durable: true }).sink} />);
    expect(screen.getByRole("status")).toHaveTextContent("มีการเช็คอินที่ยังไม่ได้ส่ง เก็บไว้ในเครื่องนี้แล้ว จะส่งให้เองเมื่อกลับมาออนไลน์");
  });
  it("pieces alone are counted", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 2, pendingCheckIns: 0, pendingPieces: 2, durable: true }).sink} />);
    expect(screen.getByRole("status")).toHaveTextContent("มีชิ้นจิ๊กซอว์ 2 ชิ้นที่ยังไม่ได้ส่ง");
  });
  it("both together", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 2, pendingCheckIns: 1, pendingPieces: 1, durable: true }).sink} />);
    expect(screen.getByRole("status")).toHaveTextContent("มีการเช็คอินและชิ้นจิ๊กซอว์ที่ยังไม่ได้ส่ง");
  });
});

// The signed-out bar (docs/plans/login-plan.md F.4, I "ระหว่างใช้งานเมื่อได้ 401", L.7): the queue learned from a 401 that the
// session ended (signed_out) or that another learner is signed in on this device (wrong_learner). The note says the items
// wait on this device and links to /login?next=<this page>; nothing else changes (no reload, no redirect).
describe("UnsavedNote: the session ended (401)", () => {
  const link = () => screen.getByRole("link", { name: "เข้าสู่ระบบ" });
  const at = (path: string) => window.history.replaceState(null, "", path);

  it("signed_out with the queue kept: one message and a link to sign in that comes back to this page", () => {
    at("/day/3?from=home");
    render(<UnsavedNote sink={fakeSink({ pending: 4, pendingAttempts: 3, durable: true, signedOut: true }).sink} />);
    const note = screen.getByRole("status");
    expect(note).toHaveTextContent("หลุดจากระบบแล้ว มี 4 รายการยังไม่ได้ส่ง เก็บไว้ในเครื่องนี้แล้ว จะส่งเมื่อเข้าสู่ระบบอีกครั้ง");
    expect(note).not.toHaveTextContent("กลับมาออนไลน์");
    expect(link()).toHaveAttribute("href", `/login?next=${encodeURIComponent("/day/3?from=home")}`);
    at("/");
  });

  it("the link's next goes through the safe next-path rule (never /login itself)", () => {
    at("/login");
    render(<UnsavedNote sink={fakeSink({ pending: 1, durable: true, signedOut: true }).sink} />);
    expect(link()).toHaveAttribute("href", "/login?next=%2F");
    at("/");
  });

  it("signed_out with the queue only in this page: says leaving loses them, and the leave prompt stays", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 2, pendingAttempts: 2, durable: false, signedOut: true }).sink} />);
    expect(screen.getByRole("status")).toHaveTextContent("หลุดจากระบบแล้ว มี 2 รายการยังไม่ได้บันทึก ถ้าออกจากหน้านี้เพื่อเข้าสู่ระบบ รายการเหล่านี้จะหาย");
    expect(link()).toBeInTheDocument();
    expect(fire().defaultPrevented).toBe(true);
  });

  it("wrong_learner: names whose answers wait and says another learner signed in on this device", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 3, pendingAttempts: 3, durable: true, wrongLearner: true, learnerName: "เอ" }).sink} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "มีผู้เรียนอีกคนเข้าสู่ระบบในเครื่องนี้ มี 3 รายการของ เอ ยังไม่ได้ส่ง เก็บไว้ในเครื่องนี้แล้ว จะส่งเมื่อ เอ เข้าสู่ระบบอีกครั้ง",
    );
    expect(link()).toBeInTheDocument();
  });

  it("wrong_learner with no name and the queue only in this page", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 1, durable: false, wrongLearner: true, learnerName: " " }).sink} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "มีผู้เรียนอีกคนเข้าสู่ระบบในเครื่องนี้ มี 1 รายการของหน้านี้ยังไม่ได้บันทึก ถ้าออกจากหน้านี้ รายการเหล่านี้จะหาย",
    );
  });

  it("merely offline (no 401): the usual note, no link", () => {
    render(<UnsavedNote sink={fakeSink({ pending: 2, pendingAttempts: 2, durable: true, status: "retrying" }).sink} />);
    expect(screen.getByRole("status")).toHaveTextContent("จะส่งให้เองเมื่อกลับมาออนไลน์");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("nothing waiting: nothing shown even if the session ended; and it goes back to the usual note once accepted", () => {
    const f = fakeSink({ pending: 0, durable: true, signedOut: true });
    const { container } = render(<UnsavedNote sink={f.sink} />);
    expect(container).toBeEmptyDOMElement();
    act(() => f.set({ pending: 1, pendingAttempts: 1 }));
    expect(link()).toBeInTheDocument();
    act(() => f.set({ signedOut: false }));
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("มีคำตอบ 1 ข้อที่ยังไม่ได้ส่ง");
  });

  it("never navigates by itself", () => {
    const before = window.location.href;
    render(<UnsavedNote sink={fakeSink({ pending: 1, durable: true, signedOut: true }).sink} />);
    expect(window.location.href).toBe(before);
  });
});
