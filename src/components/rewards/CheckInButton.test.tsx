import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { smallTargets } from "@/components/exercises/touch-target-check";
import type { SinkState } from "@/lib/offline/http-sink";
import type { CompleteResult } from "@/lib/offline/sink";
import type { CheckInRequest, CheckInResponse } from "@/lib/rewards/contract";
import { CheckInButton } from "./CheckInButton";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-12-11T01:30:00.000Z");
const done: CompleteResult<CheckInResponse> = { status: "done", response: { localDate: "2026-12-11", created: true, rewards: { balance: 6, lifetime: 6, level: 1 } } };

function fakeSink(pendingCheckIns = 0) {
  return {
    checkIn: vi.fn<(r: CheckInRequest) => Promise<CompleteResult<CheckInResponse>>>(),
    getState: (): SinkState => ({ pending: pendingCheckIns, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, pendingCheckIns, pendingPieces: 0, status: "idle" }),
    subscribe: () => () => {},
  };
}
let sink: ReturnType<typeof fakeSink>;
let ids: string[];
const show = (checkedInToday = false) => render(<CheckInButton checkedInToday={checkedInToday} sink={sink} now={() => NOW} newId={() => ids.shift()!} />);
const button = () => screen.getByRole("button", { name: "เช็คอินวันนี้ +1 แต้ม" });

beforeEach(() => {
  refresh.mockReset();
  sink = fakeSink();
  ids = [ID1, ID2];
});

describe("CheckInButton", () => {
  it("not checked in today: one button, a secondary one (the accent stays on the lesson)", () => {
    const { container } = show();
    expect(button().className).not.toMatch(/\bbg-accent\b/);
    expect(button().className).toMatch(/\brounded-xl\b/);
    expect(smallTargets(container)).toEqual([]);
  });

  it("sends a new id and the device's clock through the queue; done: a quiet done line and the page is read again", async () => {
    sink.checkIn.mockResolvedValue(done);
    show();
    await act(async () => fireEvent.click(button()));
    expect(sink.checkIn).toHaveBeenCalledWith({ id: ID1, checkedInAt: NOW.toISOString() });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("เช็คอินวันนี้แล้ว");
    expect(refresh).toHaveBeenCalled();
  });

  it("already checked in today: the quiet line only, no button, no green", () => {
    const { container } = show(true);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("เช็คอินวันนี้แล้ว")).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/good/);
  });

  it("offline: says it is kept and will be sent", async () => {
    sink.checkIn.mockResolvedValue({ status: "queued" });
    show();
    await act(async () => fireEvent.click(button()));
    expect(screen.getByRole("status")).toHaveTextContent("เช็คอินแล้ว จะส่งเมื่อกลับมาออนไลน์");
  });

  it("a check-in already waiting in the queue (an earlier visit) shows the waiting line, not the button", () => {
    sink = fakeSink(1);
    show();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("เช็คอินแล้ว จะส่งเมื่อกลับมาออนไลน์")).toBeInTheDocument();
  });

  it("a failure: try again with the same id", async () => {
    sink.checkIn.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(done);
    show();
    await act(async () => fireEvent.click(button()));
    expect(screen.getByRole("alert")).toHaveTextContent("เช็คอินไม่สำเร็จ ลองอีกครั้งได้");
    await act(async () => fireEvent.click(button()));
    expect(sink.checkIn.mock.calls.map(([r]) => r.id)).toEqual([ID1, ID1]);
  });

  it("a refusal: says so and offers the button again with a new id", async () => {
    sink.checkIn.mockResolvedValueOnce({ status: "rejected", code: 409, error: "id_conflict" }).mockResolvedValueOnce(done);
    show();
    await act(async () => fireEvent.click(button()));
    expect(screen.getByRole("alert")).toHaveTextContent("เช็คอินไม่สำเร็จ");
    await act(async () => fireEvent.click(button()));
    expect(sink.checkIn.mock.calls.map(([r]) => r.id)).toEqual([ID1, ID2]);
  });

  it("while sending the button is disabled", async () => {
    sink.checkIn.mockReturnValue(new Promise(() => {}));
    show();
    await act(async () => fireEvent.click(button()));
    expect(screen.getByRole("button", { name: "กำลังเช็คอิน…" })).toBeDisabled();
  });
});

describe("CheckInButton: when the queue sends a waiting check-in", () => {
  function settable(initial: number) {
    let pending = initial;
    const listeners = new Set<() => void>();
    const s = {
      checkIn: vi.fn<(r: CheckInRequest) => Promise<CompleteResult<CheckInResponse>>>(),
      getState: (): SinkState => ({ pending, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, pendingCheckIns: pending, pendingPieces: 0, status: "idle" }),
      subscribe: (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb)),
      set(n: number) {
        pending = n;
        listeners.forEach((l) => l());
      },
    };
    return s;
  }

  it("queued in this visit, then sent: the page is read again and the done line shows", async () => {
    const s = settable(0);
    s.checkIn.mockImplementation(async () => (s.set(1), { status: "queued" }));
    render(<CheckInButton checkedInToday={false} sink={s} now={() => NOW} newId={() => ID1} />);
    await act(async () => fireEvent.click(button()));
    expect(screen.getByText("เช็คอินแล้ว จะส่งเมื่อกลับมาออนไลน์")).toBeInTheDocument();
    act(() => s.set(0));
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByText("เช็คอินวันนี้แล้ว")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("waiting since an earlier visit (after a reload), then sent: no button in between, the page is read again", () => {
    const s = settable(1);
    render(<CheckInButton checkedInToday={false} sink={s} now={() => NOW} newId={() => ID1} />);
    expect(screen.queryByRole("button")).toBeNull();
    act(() => s.set(0));
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("เช็คอินวันนี้แล้ว")).toBeInTheDocument();
  });
});
