import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { HttpSink, SinkState } from "@/lib/offline/http-sink";
import { BonusLearnLink } from "./BonusLearnLink";

const sinkWith = (pendingBonus: number) =>
  ({
    getState: (): SinkState => ({ pending: pendingBonus, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus, status: "idle" }),
    subscribe: () => () => {},
  }) as Pick<HttpSink, "getState" | "subscribe">;

describe("BonusLearnLink (the /practice button)", () => {
  it("nothing waiting: the link to /bonus", () => {
    render(<BonusLearnLink label="เรียนคำใหม่ 10 คำ (ชุด A1)" sink={sinkWith(0)} />);
    expect(screen.getByRole("link", { name: "เรียนคำใหม่ 10 คำ (ชุด A1)" })).toHaveAttribute("href", "/bonus");
  });
  it("a bonus batch still queued: no link (the same batch would be offered again), the queued state instead", () => {
    render(<BonusLearnLink label="เรียนคำใหม่ 10 คำ (ชุด A1)" sink={sinkWith(1)} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("จะบันทึกเมื่อออนไลน์")).toBeInTheDocument();
  });
});
