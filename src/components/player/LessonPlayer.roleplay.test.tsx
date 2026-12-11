// roleplay in the real player: one self-rated attempt for the whole scripted conversation (stored, "บันทึกแล้ว", not scored,
// never in the retry round, like speak_answer). A roleplay without scripted turns stays "ยังไม่รองรับ".
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import { tapClock } from "@/components/exercises/ui/tap-guard";
import { get, readLesson } from "@/lib/answers/test-content";
import { attemptInputSchema, type AttemptInput } from "@/lib/attempts/contract";
import type { Exercise, Lesson } from "@/lib/content/schema";
import type { SyncSink } from "@/lib/offline/sink";
import { LessonPlayer } from "./LessonPlayer";

vi.spyOn(window, "scrollTo").mockImplementation(() => {});
// the double-tap guard of the roleplay reads this clock; the tests tap at once, so every reading is a second later
let tapTime = 0;
beforeEach(() => { vi.spyOn(tapClock, "now").mockImplementation(() => (tapTime += 1000)); });

const bare: Exercise = {
  id: "d001-speak-08", type: "roleplay", instruction: { th: "ฝึกสนทนา: ทักทาย" }, scenario: { en: "You meet Sam.", th: "คุณเจอแซม" }, aiRole: "a new friend",
  goals: [{ en: "Say hello", th: "ทักทาย" }, { en: "Say your name", th: "บอกชื่อ" }],
};
const scripted: Exercise = {
  ...bare, id: "d001-speak-09",
  turns: [
    { partner: { en: "Hello!", th: "สวัสดี" }, sample: { en: "Hello! Nice to meet you.", th: "สวัสดี ยินดีที่ได้รู้จัก" } },
    { partner: { en: "What is your name?" }, sample: { en: "My name is Ann.", th: "ฉันชื่อแอน" }, hint: { th: "บอกชื่อของคุณ" } },
    { partner: { en: "Nice to meet you, Ann." }, sample: { en: "Nice to meet you.", th: "ยินดีที่ได้รู้จัก" } },
  ],
};
const lessonOf = (...exercises: Exercise[]): Lesson => ({ ...readLesson(1), sections: [{ skill: "speaking", title: { en: "Speak", th: "พูด" }, exercises }] });

function setup(mode: "lesson" | "practice" = "lesson", lesson = lessonOf(scripted, get("d001-listen-01") as Exercise), practice?: { skill: "speaking"; result: Awaited<ReturnType<SyncSink["completePractice"]>> }) {
  const sent: AttemptInput[] = [];
  const sink = {
    // fire and forget, as in the real sink: the player never waits for (or sees) the server's verdict on an attempt
    sendAttempt: vi.fn((a: AttemptInput) => { sent.push(a); }),
    completeLesson: vi.fn(async () => ({ status: "queued" as const })),
    completePractice: vi.fn(async () => practice?.result ?? ({ status: "queued" as const })),
    completeCheckpoint: async () => ({ status: "queued" as const }),
    sendReview: () => {},
    completeReview: async () => ({ status: "queued" as const }),
    pendingCount: () => 1, // a queued completion stays in the queue
    subscribe: () => () => {},
  } satisfies SyncSink;
  renderWithAudio(<LessonPlayer lesson={lesson} vocab={{}} sink={sink} mode={mode} skill={practice?.skill} onReplay={() => {}} />, fakeAudio(true));
  return { sent, sink };
}
const said = () => userEvent.click(screen.getByRole("button", { name: "พูดแล้ว" }));
const save = () => userEvent.click(screen.getByRole("button", { name: "บันทึกผล" }));
const next = () => userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
const goals = () => within(screen.getByRole("group", { name: "ทำได้ตามเป้าหมายไหม" })).getAllByRole("checkbox");
async function talk() {
  await said();
  await userEvent.click(screen.getByRole("button", { name: "พิมพ์แทน" }));
  await userEvent.type(screen.getByRole("textbox", { name: "พิมพ์คำตอบของคุณ" }), "my name is ann{Enter}");
  await said();
}

describe("LessonPlayer: roleplay", () => {
  it("with scripted turns it is played, not shown as unsupported; nothing is sent and there is no ถัดไป during the conversation", async () => {
    const { sent } = setup();
    expect(screen.queryByText("ยังไม่รองรับ")).toBeNull();
    expect(screen.getByText("Hello!")).toBeInTheDocument();
    await talk();
    expect(sent).toHaveLength(0); // one attempt per exercise, never one per turn
    expect(screen.queryByRole("button", { name: "ถัดไป" })).toBeNull();
  });

  it("บันทึกผล stores ONE valid attempt with every turn and every goal; the bar says บันทึกแล้ว (never right or wrong)", async () => {
    const { sent } = setup();
    await talk();
    await userEvent.click(goals()[0]);
    await save();
    expect(screen.getByRole("status")).toHaveTextContent("บันทึกแล้ว");
    expect(screen.getByRole("status")).not.toHaveTextContent(/ถูกต้อง|ยังไม่ถูก/);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "ถัดไป" }));
    expect(sent).toHaveLength(1);
    expect(attemptInputSchema.safeParse(sent[0]).success).toBe(true);
    expect(sent[0]).toMatchObject({
      exerciseId: "d001-speak-09", source: "lesson", attemptNo: 1,
      answer: { kind: "roleplay", turns: [{ mode: "spoken" }, { mode: "typed", text: "my name is ann" }, { mode: "spoken" }], goals: [true, false] },
    });
  });

  it("goals left unticked do not bring it back: no retry round, it is not in the lesson score, and the lesson completes", async () => {
    const { sent, sink } = setup();
    await talk();
    await save();
    await next();
    await userEvent.click(screen.getByRole("radio", { name: "Sam" }));
    await userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    await next();
    expect(screen.queryByText("ทบทวนข้อที่ตอบผิด")).toBeNull();
    expect(await screen.findByRole("heading", { level: 1, name: "จบบทเรียนแล้ว" })).toBeInTheDocument();
    expect(screen.getByTestId("score")).toHaveTextContent(/^คะแนนบทเรียน 100%$/); // only the graded listening item counts
    expect(sent.map((a) => [a.exerciseId, a.attemptNo])).toEqual([["d001-speak-09", 1], ["d001-listen-01", 1]]);
    expect(sink.completeLesson).toHaveBeenCalledTimes(1);
  });

  it("replay (practice mode): sent as practice", async () => {
    const { sent } = setup("practice");
    await talk();
    await save();
    expect(sent[0]).toMatchObject({ exerciseId: "d001-speak-09", source: "practice", answer: { kind: "roleplay" } });
  });

  it("a roleplay without turns is still ยังไม่รองรับ: skippable, nothing sent, and the scripted one after it plays", async () => {
    const { sent } = setup("lesson", lessonOf(bare, scripted));
    expect(screen.getByText("ยังไม่รองรับ")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "พูดแล้ว" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "ข้าม" }));
    expect(screen.queryByText("ยังไม่รองรับ")).toBeNull();
    await talk();
    await save();
    expect(sent.map((a) => a.exerciseId)).toEqual(["d001-speak-09"]);
  });

  // Review of PR #96 (N2): the completion screen of a skill replay knew "self-rated" only as kind "self".
  it("a speaking replay whose only answer is a roleplay ends with the self-rated line, not with \"no scored items\"", async () => {
    const result = {
      status: "done" as const,
      response: { session: { sessionId: "s", day: 1, skill: "speaking" as const, score: null, graded: 0 }, lessonScore: 1, streak: { current: 1, longest: 1 }, countedForStreak: false },
    };
    setup("practice", lessonOf(scripted), { skill: "speaking", result });
    await talk();
    await save();
    await next();
    await screen.findByText("จบการเล่นซ้ำแล้ว");
    expect(screen.getByText("ส่วนนี้ประเมินตัวเอง ไม่มีคะแนน")).toBeInTheDocument();
    expect(screen.queryByText("ส่วนนี้ไม่มีข้อที่ให้คะแนน")).toBeNull();
  });
});
