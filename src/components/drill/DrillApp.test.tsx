import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import { dictation } from "@/lib/drills/test-fixtures";
import type { DrillItem } from "@/lib/drills/types";
import type { SyncSink } from "@/lib/offline/sink";
import { DrillApp, type DrillAppProps } from "./DrillApp";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.spyOn(window, "scrollTo").mockImplementation(() => {});

const items: DrillItem[] = Array.from({ length: 8 }, (_, i) => {
  const exercise = dictation(1, i + 1);
  return { id: exercise.id, exercise, section: { skill: "listening", title: { en: "Listening", th: "การฟัง" } }, day: 1, graded: true, difficulty: i };
});
const sink = {
  sendAttempt: () => {}, completeLesson: async () => ({ status: "queued" as const }), completePractice: async () => ({ status: "queued" as const }),
  completeCheckpoint: async () => ({ status: "queued" as const }), sendReview: () => {}, completeReview: async () => ({ status: "queued" as const }),
  pendingCount: () => 0, subscribe: () => () => {},
} satisfies SyncSink;
const view = { getState: () => ({ pending: 0, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, status: "idle" as const }), subscribe: () => () => {} };

function show(over: Partial<DrillAppProps> = {}) {
  const props: DrillAppProps = {
    mode: "drill", items, vocab: {}, meta: { weakness: "weakness:exerciseType:dictation", date: "2026-06-15", round: 0 }, angle: "exerciseType",
    label: { th: "เขียนตามคำบอก", en: null }, before: 0.45, earlier: [], priorPassOn: null, sink, unsaved: view, ...over,
  };
  renderWithAudio(<DrillApp {...props} />, fakeAudio());
}

describe("DrillApp", () => {
  it("drill: explains the weakness first, then plays the items", async () => {
    show();
    expect(screen.getByRole("heading", { level: 1, name: "บทฝึก: เขียนตามคำบอก" })).toBeInTheDocument();
    expect(screen.getByText(/ข้อประเภทนี้ตอบผิดบ่อย/)).toBeInTheDocument();
    expect(screen.getByText(/8 ข้อ เรียงจากง่ายไปยาก/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "เริ่มฝึก" }));
    expect(screen.getByText("ข้อ 1 / 8")).toBeInTheDocument();
  });

  it("retest: states the rules and the error rate before practice", async () => {
    show({ mode: "retest" });
    expect(screen.getByRole("heading", { level: 1, name: "บททดสอบ: เขียนตามคำบอก" })).toBeInTheDocument();
    expect(screen.getByText(/ไม่มีเฉลยระหว่างทำ/)).toBeInTheDocument();
    expect(screen.getByText(/ผิด 45%/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "เริ่มทดสอบ" }));
    expect(screen.getByText("บททดสอบ · เขียนตามคำบอก")).toBeInTheDocument();
  });
});
