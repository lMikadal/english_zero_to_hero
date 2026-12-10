// The player playing a practice set (เลือกฝึกเอง): exercises of one skill from several finished days (docs/plans/replay-plan.md 9).
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import { readLesson } from "@/lib/answers/test-content";
import type { AttemptInput, CompletePracticeResponse } from "@/lib/attempts/contract";
import type { CompleteResult, SyncSink } from "@/lib/offline/sink";
import { buildPracticeSet, setSections } from "@/lib/practice/set";
import { LessonPlayer } from "./LessonPlayer";

vi.spyOn(window, "scrollTo").mockImplementation(() => {});

const DONE: CompleteResult<CompletePracticeResponse> = {
  status: "done",
  response: { session: { sessionId: "x", day: null, skill: "reading", score: 1, graded: 3 }, lessonScore: null, streak: { current: 2, longest: 2 }, countedForStreak: true },
};
const lessons = [1, 2, 3].map((day) => ({ day, lesson: readLesson(day) }));
const items = buildPracticeSet(lessons, "reading", "2026-12-08", 2);

function setup() {
  const sent: AttemptInput[] = [];
  const sink = {
    sendAttempt: vi.fn((a: AttemptInput) => { sent.push(a); }),
    completeLesson: vi.fn(async () => ({ status: "queued" as const })),
    completePractice: vi.fn(async () => DONE),
    completeCheckpoint: async () => ({ status: "queued" as const }),
    sendReview: () => {},
    completeReview: async () => ({ status: "queued" as const }),
    pendingCount: () => 0,
    subscribe: () => () => {},
  } satisfies SyncSink;
  renderWithAudio(<LessonPlayer set={{ skill: "reading", date: "2026-12-08", n: 2, sections: setSections(items) }} vocab={{}} sink={sink} />, fakeAudio());
  return { sink, sent };
}

/** Answers the read_passage on screen: the first choice of every question, then ตรวจคำตอบ and ถัดไป. */
async function answerShown() {
  for (const group of screen.getAllByRole("radiogroup")) await userEvent.click(group.querySelector("[role=radio]")!);
  await userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
  await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
}

describe("LessonPlayer playing a practice set", () => {
  it("names the set and its skill in the header and counts the set's items", () => {
    setup();
    expect(screen.getByText("ชุดฝึก · อ่าน")).toBeInTheDocument();
    expect(screen.getByText(`ข้อ 1 / ${items.length}`)).toBeInTheDocument();
  });

  it("plays the items in set order, sends source practice, and completes with kind set", async () => {
    const { sink, sent } = setup();
    for (let i = 0; i < items.length; i++) await answerShown();
    // wrong answers come back in the retry round; answer until the end screen
    for (let k = 0; k < items.length && !screen.queryByText("จบชุดฝึกแล้ว"); k++) await answerShown();
    expect(screen.getByText("จบชุดฝึกแล้ว")).toBeInTheDocument();
    expect(sent.filter((a) => a.attemptNo === 1).map((a) => a.exerciseId)).toEqual(items.map((i) => i.exercise.id));
    expect(sent.every((a) => a.source === "practice")).toBe(true);
    expect(sink.completeLesson).not.toHaveBeenCalled();
    expect(sink.completePractice).toHaveBeenCalledTimes(1);
    expect((sink.completePractice.mock.calls[0] as unknown[])[0]).toEqual({
      kind: "set", skill: "reading", date: "2026-12-08", n: 2, sessionId: sent[0].sessionId, completedAt: expect.any(String),
    });
    expect(screen.getByRole("link", { name: "ฝึกอีกชุด" })).toHaveAttribute("href", "/practice/set?skill=reading&n=3");
  });
});

// audit #4: a practice set is not resumed either (a new player, a new session, from the first item).
describe("LessonPlayer practice set exit", () => {
  it("asks before leaving once an item was answered, in the set's own words", async () => {
    setup();
    const exit = () => screen.getByRole("link", { name: "ออก กลับหน้าแรก" });
    await userEvent.click(exit());
    expect(screen.queryByRole("dialog")).toBeNull();
    await answerShown();
    await userEvent.click(exit());
    const dialog = screen.getByRole("dialog", { name: "ออกจากชุดฝึกนี้?" });
    expect(dialog).toHaveAccessibleDescription("ถ้าออกตอนนี้ ครั้งหน้าจะเริ่มชุดนี้ใหม่ตั้งแต่ข้อแรก");
    expect(screen.getByRole("button", { name: "ฝึกต่อ" })).toHaveFocus();
    expect(screen.getByRole("link", { name: "ออกจากชุดฝึก" })).toHaveAttribute("href", "/");
  });
});
