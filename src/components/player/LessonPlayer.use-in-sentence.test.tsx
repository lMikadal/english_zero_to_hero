// use_in_sentence in the real player: self-rated like speak_answer (stored, "บันทึกแล้ว", not scored, never in the retry round),
// with the typed sentence in the attempt.
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import { get, readLesson } from "@/lib/answers/test-content";
import { attemptInputSchema, type AttemptInput } from "@/lib/attempts/contract";
import type { Exercise, Lesson } from "@/lib/content/schema";
import type { SyncSink } from "@/lib/offline/sink";
import { LessonPlayer } from "./LessonPlayer";

vi.spyOn(window, "scrollTo").mockImplementation(() => {});

const sentence: Exercise = { id: "d001-write-09", type: "use_in_sentence", instruction: { th: "แต่งประโยคด้วยคำนี้" }, vocabId: "v-cat", prompt: "เล่าเรื่องแมว" };
const lesson: Lesson = { ...readLesson(1), sections: [{ skill: "writing", title: { en: "Write", th: "เขียน" }, exercises: [sentence, get("d001-listen-01") as Exercise] }] };
const vocab = { "v-cat": { word: "cat", th: "แมว", ipa: { us: "/x/", uk: "/x/" }, spellings: ["cat"], pos: "noun", forms: { plural: "cats" }, examples: [{ en: "My cat is big.", th: "แมวของฉันตัวใหญ่" }] } };

function setup(mode: "lesson" | "practice" = "lesson") {
  const sent: AttemptInput[] = [];
  const sink = {
    sendAttempt: vi.fn((a: AttemptInput) => { sent.push(a); }),
    completeLesson: vi.fn(async () => ({ status: "queued" as const })),
    completePractice: vi.fn(async () => ({ status: "queued" as const })),
    completeCheckpoint: async () => ({ status: "queued" as const }),
    sendReview: () => {},
    completeReview: async () => ({ status: "queued" as const }),
    pendingCount: () => 1, // a queued completion stays in the queue
    subscribe: () => () => {},
  } satisfies SyncSink;
  renderWithAudio(<LessonPlayer lesson={lesson} vocab={vocab} sink={sink} mode={mode} onReplay={() => {}} />, fakeAudio(true));
  return { sent, sink };
}
const box = () => screen.getByRole("textbox", { name: "เขียนประโยคของคุณ" });
const check = () => userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
const next = () => userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));

describe("LessonPlayer: use_in_sentence", () => {
  it("keeps ตรวจคำตอบ under the sentence box, not in the bar: the bar is behind the iPhone keyboard and Return makes a new line", async () => {
    setup();
    const button = screen.getByRole("button", { name: "ตรวจคำตอบ" });
    expect(screen.getAllByRole("button", { name: "ตรวจคำตอบ" })).toHaveLength(1);
    expect(screen.getByTestId("action-bar")).not.toContainElement(button);
    expect(box().closest("form")).toContainElement(button);
    // the bar holds no button before the answer (no empty gap, no second action)
    expect(screen.getByTestId("action-bar").querySelector("button")).toBeNull();
  });

  it("is played, not shown as unsupported; no ถัดไป until the learner has rated the sentence", async () => {
    setup();
    expect(screen.queryByText("ยังไม่รองรับ")).toBeNull();
    await userEvent.type(box(), "I have two cats.");
    await check();
    expect(screen.queryByRole("button", { name: "ถัดไป" })).toBeNull();
    expect(screen.getByText("My cat is big.")).toBeInTheDocument();
  });

  it("the rating stores one valid attempt with the sentence; the bar says บันทึกแล้ว (never right or wrong)", async () => {
    const { sent } = setup();
    await userEvent.type(box(), "I have two cats.");
    await check();
    await userEvent.click(screen.getByRole("button", { name: "เขียนได้" }));
    expect(screen.getByRole("status")).toHaveTextContent("บันทึกแล้ว");
    expect(screen.getByRole("status")).not.toHaveTextContent(/ถูกต้อง|ยังไม่ถูก/);
    expect(sent).toHaveLength(1);
    expect(attemptInputSchema.safeParse(sent[0]).success).toBe(true);
    expect(sent[0]).toMatchObject({ exerciseId: "d001-write-09", source: "lesson", attemptNo: 1, answer: { kind: "self", rating: "ok", text: "I have two cats." } });
  });

  it("ยังไม่มั่นใจ does not bring the item back: there is no retry round for it (like speak_answer), and it does not count in the lesson score", async () => {
    const { sent, sink } = setup();
    await userEvent.type(box(), "I have two cats.");
    await check();
    await userEvent.click(screen.getByRole("button", { name: "ยังไม่มั่นใจ" }));
    await next();
    await userEvent.click(screen.getByRole("radio", { name: "Sam" }));
    await check();
    await next();
    expect(screen.queryByText("ทบทวนข้อที่ตอบผิด")).toBeNull();
    expect(await screen.findByRole("heading", { level: 1, name: "จบบทเรียนแล้ว" })).toBeInTheDocument();
    expect(screen.getByTestId("score")).toHaveTextContent(/^คะแนนบทเรียน 100%$/); // only the graded listening item counts
    expect(sent.map((a) => [a.exerciseId, a.attemptNo])).toEqual([["d001-write-09", 1], ["d001-listen-01", 1]]);
    expect(sink.completeLesson).toHaveBeenCalledTimes(1);
  });

  it("replay (practice mode): sent as practice", async () => {
    const { sent } = setup("practice");
    await userEvent.type(box(), "My cat sleeps a lot.");
    await check();
    await userEvent.click(screen.getByRole("button", { name: "เขียนได้" }));
    expect(sent[0]).toMatchObject({ exerciseId: "d001-write-09", source: "practice", answer: { kind: "self", rating: "ok", text: "My cat sleeps a lot." } });
  });
});
