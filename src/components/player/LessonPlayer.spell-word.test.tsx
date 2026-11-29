// spell_word in the real player: graded on the device with the page's vocab lookup, wrong answers come back in the retry
// round like dictation, and a replay sends them as practice.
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

const spell: Exercise = { id: "d001-vocab-09", type: "spell_word", instruction: { th: "ฟังแล้วสะกดคำ" }, vocabId: "v-colour" };
const lesson: Lesson = { ...readLesson(1), sections: [{ skill: "listening", title: { en: "Words", th: "คำศัพท์" }, exercises: [spell, get("d001-listen-01") as Exercise] }] };
const vocab = { "v-colour": { word: "colour", th: "สี", ipa: { us: "/x/", uk: "/x/" }, spellings: ["colour", "color"] } };

function setup(mode: "lesson" | "practice" = "lesson", audio = true) {
  const sent: AttemptInput[] = [];
  const sink = {
    sendAttempt: vi.fn((a: AttemptInput) => { sent.push(a); }),
    completeLesson: vi.fn(async () => ({ status: "queued" as const })),
    completePractice: vi.fn(async () => ({ status: "queued" as const })),
    completeCheckpoint: async () => ({ status: "queued" as const }),
    sendReview: () => {},
    completeReview: async () => ({ status: "queued" as const }),
    pendingCount: () => 0,
    subscribe: () => () => {},
  } satisfies SyncSink;
  renderWithAudio(<LessonPlayer lesson={lesson} vocab={vocab} sink={sink} mode={mode} onReplay={() => {}} />, fakeAudio(audio));
  return { sent, sink };
}
const box = () => screen.getByRole("textbox", { name: "พิมพ์คำที่ได้ยิน" });
const check = () => userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
const next = () => userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
const status = () => screen.getByRole("status");

describe("LessonPlayer: spell_word", () => {
  it("is played, not shown as unsupported", () => {
    setup();
    expect(screen.queryByText("ยังไม่รองรับ")).toBeNull();
    expect(box()).toBeInTheDocument();
    expect(screen.getByText("สี")).toBeInTheDocument();
  });

  it("a right spelling (either one of the two) is right at once: ✓ ถูกต้อง, one valid text attempt", async () => {
    const { sent } = setup();
    await userEvent.type(box(), "Color");
    await check();
    expect(status()).toHaveTextContent("ถูกต้อง");
    expect(sent).toHaveLength(1);
    expect(attemptInputSchema.safeParse(sent[0]).success).toBe(true);
    expect(sent[0]).toMatchObject({ exerciseId: "d001-vocab-09", source: "lesson", attemptNo: 1, answer: { kind: "text", text: "Color" } });
  });

  it("a wrong spelling: ✗ ยังไม่ถูก in the bar (no answer line there), the diff in the exercise, and the item comes back in the retry round as attempt 2", async () => {
    const { sent } = setup();
    await userEvent.type(box(), "colur");
    await check();
    expect(status()).toHaveTextContent("ยังไม่ถูก");
    expect(status()).not.toHaveTextContent("คำตอบที่ถูกต้อง");
    expect(screen.getByTestId("spelling-diff")).toHaveTextContent("colour");
    await next();
    await userEvent.click(screen.getByRole("radio", { name: "Sam" }));
    await check();
    await next();
    expect(screen.getByText("ทบทวนข้อที่ตอบผิด")).toBeInTheDocument();
    expect(box()).toHaveValue(""); // a clean remount: nothing left of the first try
    expect(screen.queryByTestId("spelling-diff")).toBeNull();
    await userEvent.type(box(), "colour");
    await check();
    expect(status()).toHaveTextContent("ถูกต้อง");
    expect(sent.map((a) => [a.exerciseId, a.attemptNo, a.answer.kind])).toEqual([["d001-vocab-09", 1, "text"], ["d001-listen-01", 1, "choice"], ["d001-vocab-09", 2, "text"]]);
  });

  it("no English voice: the hint replaces the sound and the item is answered and graded all the same (never skipped)", async () => {
    const { sent } = setup("lesson", false);
    expect(await screen.findByTestId("spelling-hint")).toHaveTextContent("c _ _ _ _ _");
    expect(screen.queryByRole("button", { name: "ข้าม" })).toBeNull();
    await userEvent.type(box(), "colour");
    await check();
    expect(status()).toHaveTextContent("ถูกต้อง");
    expect(sent).toHaveLength(1);
  });

  it("replay (practice mode): the same exercise, sent as practice", async () => {
    const { sent } = setup("practice");
    await userEvent.type(box(), "colour");
    await check();
    expect(sent[0]).toMatchObject({ exerciseId: "d001-vocab-09", source: "practice", attemptNo: 1 });
  });
});
