import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import type { AttemptInput } from "@/lib/attempts/contract";
import { dictation } from "@/lib/drills/test-fixtures";
import type { DrillItem, DrillMode } from "@/lib/drills/types";
import type { SyncSink } from "@/lib/offline/sink";
import { DrillPlayer, type DrillAnswered, type DrillPlayerProps } from "./DrillPlayer";

vi.spyOn(window, "scrollTo").mockImplementation(() => {});

const META = { weakness: "weakness:exerciseType:dictation", date: "2026-06-15", round: 0 };
const items: DrillItem[] = [1, 2].map((n) => {
  const exercise = dictation(1, n);
  return { id: exercise.id, exercise, section: { skill: "listening", title: { en: "Listening", th: "การฟัง" } }, day: 1, graded: true, difficulty: n };
});

function setup(mode: DrillMode, resume: DrillPlayerProps["resume"] = null) {
  const sent: AttemptInput[] = [];
  const sink = {
    sendAttempt: vi.fn((a: AttemptInput) => { sent.push(a); }),
    completeLesson: async () => ({ status: "queued" as const }),
    completePractice: async () => ({ status: "queued" as const }),
    completeCheckpoint: async () => ({ status: "queued" as const }),
    sendReview: () => {},
    completeReview: async () => ({ status: "queued" as const }),
    pendingCount: () => 0,
    subscribe: () => () => {},
  } satisfies SyncSink;
  let finished: DrillAnswered[] | null = null;
  renderWithAudio(
    <DrillPlayer mode={mode} items={items} vocab={{}} sink={sink} meta={META} label="เขียนตามคำบอก" resume={resume} end={(answered) => { finished = answered; return <p>END</p>; }} />,
    fakeAudio(),
  );
  return { sent, finished: () => finished };
}

const type = async (text: string) => {
  await userEvent.type(screen.getByRole("textbox"), text);
  await userEvent.click(screen.getByRole("button", { name: /^(ตรวจคำตอบ|ยืนยันคำตอบ)$/ }));
};
const next = () => userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));

describe("DrillPlayer", () => {
  it("drill: shows right or wrong at once and sends each answer as a drill attempt of this set", async () => {
    const { sent, finished } = setup("drill");
    expect(screen.getByText("บทฝึก · เขียนตามคำบอก")).toBeInTheDocument();
    expect(screen.getByText("ข้อ 1 / 2")).toBeInTheDocument();
    await type("wrong words");
    expect(screen.getByRole("status")).toHaveTextContent("✗ ยังไม่ถูก");
    expect(screen.getByText("Sentence 1 1")).toBeInTheDocument(); // the right answer
    await next();
    await type("Sentence 1 2");
    expect(screen.getByRole("status")).toHaveTextContent("✓ ถูกต้อง");
    await next();
    expect(screen.getByText("END")).toBeInTheDocument(); // no retry round in a drill
    expect(sent.map((a) => [a.exerciseId, a.source, a.attemptNo, a.drill])).toEqual([
      ["d001-listen-01", "drill", 1, META],
      ["d001-listen-02", "drill", 1, META],
    ]);
    expect(new Set(sent.map((a) => a.sessionId)).size).toBe(1);
    expect(finished()?.map((a) => a.score)).toEqual([0, 1]);
  });

  it("retest: no right or wrong while answering, answers sent as retest attempts", async () => {
    const { sent, finished } = setup("retest");
    expect(screen.getByText("บททดสอบ · เขียนตามคำบอก")).toBeInTheDocument();
    await type("wrong words");
    expect(screen.getByRole("status")).not.toHaveTextContent(/✗|ยังไม่ถูก/);
    expect(screen.queryByText("Sentence 1 1")).not.toBeInTheDocument();
    expect(screen.getByText("บันทึกคำตอบแล้ว")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ตรวจคำตอบ" })).not.toBeInTheDocument(); // the checkpoint's wording: ยืนยันคำตอบ
    await next();
    await type("Sentence 1 2");
    expect(screen.getByRole("status")).not.toHaveTextContent(/✓|ถูกต้อง/);
    await next();
    expect(sent.map((a) => a.source)).toEqual(["retest", "retest"]);
    expect(finished()?.map((a) => a.score)).toEqual([0, 1]);
  });

  it("resumes a set left midway: the same session, only the items not answered yet, and the stored answers counted at the end", async () => {
    const SESSION = "77777777-7777-4777-8777-777777777777";
    const { sent, finished } = setup("retest", { sessionId: SESSION, answered: [{ exerciseId: "d001-listen-01", score: 0 }] });
    expect(screen.getByText("ข้อ 1 / 1")).toBeInTheDocument();
    await type("Sentence 1 2");
    await next();
    expect(sent.map((a) => [a.exerciseId, a.sessionId])).toEqual([["d001-listen-02", SESSION]]);
    expect(finished()).toEqual([{ attemptId: null, score: 0 }, { attemptId: sent[0].id, score: 1 }]);
  });
});

// ui-v3 step 1: the drill shares the lesson's feedback bar; a retest shows no right or wrong, so its bar is not tinted.
describe("DrillPlayer answer bar", () => {
  const bar = () => screen.getByTestId("action-bar");
  it("drill: wrong tints the bar bad-soft, right tints it good-soft", async () => {
    setup("drill");
    await type("wrong words");
    expect(bar()).toHaveClass("bg-bad-soft", "border-bad");
    await next();
    await type("Sentence 1 2");
    expect(bar()).toHaveClass("bg-good-soft", "border-good");
  });
  it("the check button sits in the bar (ui-v3 audit #3)", () => {
    setup("drill");
    expect(bar()).toContainElement(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
  });
  it("retest: ยืนยันคำตอบ sits in the bar", () => {
    setup("retest");
    expect(bar()).toContainElement(screen.getByRole("button", { name: "ยืนยันคำตอบ" }));
  });
  it("retest: the bar stays the neutral card panel whatever the answer", async () => {
    setup("retest");
    await type("Sentence 1 1");
    expect(bar()).toHaveClass("bg-card");
    for (const c of ["bg-good-soft", "bg-bad-soft", "feedback-bar-in"]) expect(bar()).not.toHaveClass(c);
  });
});

// audit #4: a drill or retest left midway is resumed the same day (drill-session.ts `resume`), so the sheet says so.
describe("DrillPlayer exit", () => {
  const exit = () => screen.getByRole("link", { name: "ออก กลับหน้าแรก" });
  it.each([
    ["drill", "ออกจากบทฝึกนี้?", "ฝึกต่อ", "ออกจากบทฝึก"],
    ["retest", "ออกจากบททดสอบนี้?", "ทำต่อ", "ออกจากบททดสอบ"],
  ] as const)("%s: leaves at once before any answer, asks after one", async (mode, title, stay, leave) => {
    setup(mode);
    await userEvent.click(exit());
    expect(screen.queryByRole("dialog")).toBeNull();
    await type("wrong words");
    await userEvent.click(exit());
    const dialog = screen.getByRole("dialog", { name: title });
    expect(dialog).toHaveAccessibleDescription("คำตอบที่ตอบไปแล้วเก็บไว้ กลับมาทำต่อจากข้อที่ค้างไว้ได้ภายในวันนี้");
    expect(screen.getByRole("button", { name: stay })).toHaveFocus();
    expect(screen.getByRole("link", { name: leave })).toHaveAttribute("href", "/");
  });
});
