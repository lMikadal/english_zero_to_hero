// "ให้ AI ตรวจ" in the real player (docs/plans/ai-plan.md D1, D2, D5, PR 6): the flag comes from the page (server), the button
// only after the exercise's own answer is saved, and the AI never changes the attempt, the bar, ถัดไป or the queue.
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import { get, readLesson } from "@/lib/answers/test-content";
import type { AttemptInput } from "@/lib/attempts/contract";
import type { Exercise, Lesson } from "@/lib/content/schema";
import type { SyncSink } from "@/lib/offline/sink";
import { API_WRITING_FEEDBACK } from "@/lib/writing-feedback/contract";
import { LessonPlayer } from "./LessonPlayer";

vi.spyOn(window, "scrollTo").mockImplementation(() => {});

const freeWrite = get("d007-write-01") as Extract<Exercise, { type: "free_write" }>;
const sentence: Exercise = { id: "d007-write-09", type: "use_in_sentence", instruction: { th: "แต่งประโยคด้วยคำนี้" }, vocabId: "v-cat", prompt: "เล่าเรื่องแมว" };
const lesson: Lesson = { ...readLesson(7), sections: [{ skill: "writing", title: { en: "Write", th: "เขียน" }, exercises: [freeWrite, sentence] }] };
const vocab = { "v-cat": { word: "cat", th: "แมว", ipa: { us: "/x/", uk: "/x/" }, spellings: ["cat"], pos: "noun", forms: { plural: "cats" }, examples: [{ en: "My cat is big.", th: "แมวของฉันตัวใหญ่" }] } };
const TEXT = Array.from({ length: freeWrite.minWords }, (_, i) => `word${i}`).join(" ");
const feedback = { inputIssue: "none", errors: [], corrected: TEXT, verdict: "correct", praiseTh: "ดีมาก" };

function fakeFetch() {
  return vi.fn(async () => new Response(JSON.stringify({ ok: true, feedback }), { status: 200, headers: { "content-type": "application/json" } }));
}

function setup(aiWriting?: boolean) {
  const fetchMock = fakeFetch();
  vi.stubGlobal("fetch", fetchMock);
  const sent: AttemptInput[] = [];
  const sink = {
    sendAttempt: vi.fn((a: AttemptInput) => { sent.push(a); }),
    completeLesson: vi.fn(async () => ({ status: "queued" as const })),
    completePractice: vi.fn(async () => ({ status: "queued" as const })),
    completeCheckpoint: vi.fn(async () => ({ status: "queued" as const })),
    sendReview: vi.fn(),
    completeReview: vi.fn(async () => ({ status: "queued" as const })),
    pendingCount: () => 1,
    subscribe: () => () => {},
  } satisfies SyncSink;
  const props = aiWriting === undefined ? {} : { aiWriting };
  const out = renderWithAudio(<LessonPlayer lesson={lesson} vocab={vocab} sink={sink} {...props} />, fakeAudio(true));
  return { ...out, sent, sink, fetchMock };
}
/** innerHTML without React's per-mount useId values, so two mounts of the same screen compare equal. */
const norm = (html: string) => html.replace(/_r_[0-9a-z]+_|«r[0-9a-z]+»|:r[0-9a-z]+:/g, "<id>");
const aiButton = () => screen.queryByRole("button", { name: "ให้ AI ตรวจ" });
const stable = (a: AttemptInput) => ({ exerciseId: a.exerciseId, source: a.source, attemptNo: a.attemptNo, answer: a.answer });

async function writeAndSave() {
  await userEvent.type(screen.getByRole("textbox", { name: "เขียนคำตอบ" }), TEXT);
  await userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
}
async function sentenceAndRate() {
  await userEvent.type(screen.getByRole("textbox", { name: "เขียนประโยคของคุณ" }), "I have two cats.");
  await userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
  await userEvent.click(screen.getByRole("button", { name: "เขียนได้" }));
}

/** The whole lesson, tapping ให้ AI ตรวจ wherever it is offered; returns what the player sent. */
async function playThrough(tapAi: boolean) {
  await writeAndSave();
  if (tapAi && aiButton()) { await userEvent.click(aiButton()!); await screen.findByRole("region", { name: "ผลตรวจจาก AI" }); }
  expect(screen.getAllByRole("status")[0]).toHaveTextContent("บันทึกแล้ว");
  expect(screen.getByRole("button", { name: "ถัดไป" })).toBeEnabled();
  await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
  await sentenceAndRate();
  if (tapAi && aiButton()) { await userEvent.click(aiButton()!); await screen.findByRole("region", { name: "ผลตรวจจาก AI" }); }
  expect(screen.getAllByRole("status")[0]).toHaveTextContent("บันทึกแล้ว");
  await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
  expect(await screen.findByRole("heading", { level: 1, name: "จบบทเรียนแล้ว" })).toBeInTheDocument();
}

describe("LessonPlayer: ให้ AI ตรวจ", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  });

  it("flag off: no button anywhere, no request, and the DOM is the same as a player that never heard of the feature", async () => {
    const snapshots: string[][] = [];
    for (const flag of [false, undefined]) {
      const r = setup(flag);
      const html = [norm(r.container.innerHTML)];
      await writeAndSave();
      expect(aiButton()).toBeNull();
      html.push(norm(r.container.innerHTML));
      await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
      await sentenceAndRate();
      expect(aiButton()).toBeNull();
      html.push(norm(r.container.innerHTML));
      expect(r.fetchMock).not.toHaveBeenCalled();
      snapshots.push(html);
      r.unmount();
    }
    expect(snapshots[0]).toEqual(snapshots[1]);
  });

  it("flag on: nothing changes before the answer is saved; the button appears only after it (plan D1)", async () => {
    const on = setup(true);
    const onBefore = norm(on.container.innerHTML);
    on.unmount();
    const off = setup(false);
    expect(norm(off.container.innerHTML)).toBe(onBefore);
    off.unmount();

    setup(true);
    await userEvent.type(screen.getByRole("textbox", { name: "เขียนคำตอบ" }), TEXT);
    expect(aiButton()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    expect(aiButton()).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
    await userEvent.type(screen.getByRole("textbox", { name: "เขียนประโยคของคุณ" }), "I have two cats.");
    await userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    expect(aiButton()).toBeNull(); // the learner rates the sentence against the models first
    await userEvent.click(screen.getByRole("button", { name: "เขียนได้" }));
    expect(aiButton()).toBeEnabled();
  });

  it("the attempts, the bar, ถัดไป and the end of the lesson are identical with and without the AI check", async () => {
    const without = setup(false);
    await playThrough(false);
    const a = without.sent.map(stable);
    const callsA = { complete: without.sink.completeLesson.mock.calls.length, review: without.sink.sendReview.mock.calls.length };
    without.unmount();

    const withAi = setup(true);
    await playThrough(true);
    expect(withAi.fetchMock).toHaveBeenCalledTimes(2); // one per writing exercise, both to the AI route
    for (const call of withAi.fetchMock.mock.calls as unknown as [string][]) expect(call[0]).toBe(API_WRITING_FEEDBACK);
    expect(withAi.sent.map(stable)).toEqual(a);
    expect(withAi.sink.sendAttempt).toHaveBeenCalledTimes(2);
    expect({ complete: withAi.sink.completeLesson.mock.calls.length, review: withAi.sink.sendReview.mock.calls.length }).toEqual(callsA);
    expect(a).toEqual([
      { exerciseId: "d007-write-01", source: "lesson", attemptNo: 1, answer: { kind: "text", text: TEXT } },
      { exerciseId: "d007-write-09", source: "lesson", attemptNo: 1, answer: { kind: "self", rating: "ok", text: "I have two cats." } },
    ]);
  });

  it("the request goes straight to the route, never through the offline queue; offline it sends nothing", async () => {
    const r = setup(true);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await writeAndSave();
    await userEvent.click(aiButton()!);
    expect(r.fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("ai-error")).toHaveTextContent(/^ต้องใช้อินเทอร์เน็ต/);
    expect(r.sink.sendAttempt).toHaveBeenCalledTimes(1); // the lesson's own answer, nothing else
    expect(r.sink.sendReview).not.toHaveBeenCalled();
    await act(async () => {});
  });
});
