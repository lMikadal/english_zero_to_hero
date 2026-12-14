// "คุยต่อกับ AI" in the real player (docs/plans/ai-plan.md D2, D3, D5, PR 8): the flag comes from the page (server), the
// entry only after the roleplay's own answer is saved, and the chat never changes the attempt, the bar, ถัดไป or the queue.
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import { tapClock } from "@/components/exercises/ui/tap-guard";
import { readLesson } from "@/lib/answers/test-content";
import type { AttemptInput } from "@/lib/attempts/contract";
import { API_CONVERSATION } from "@/lib/conversation/contract";
import type { Exercise, Lesson } from "@/lib/content/schema";
import type { SyncSink } from "@/lib/offline/sink";
import { LessonPlayer } from "./LessonPlayer";

const day = readLesson(173);
const roleplay = day.sections.flatMap((s) => s.exercises).find((e) => e.id === "d173-speak-03") as Extract<Exercise, { type: "roleplay" }>;
const after = day.sections.flatMap((s) => s.exercises).find((e) => e.id === "d173-speak-02")!; // speak_answer: self-rated, no AI
const lesson: Lesson = { ...day, sections: [{ skill: "speaking", title: { en: "Speak", th: "พูด" }, exercises: [roleplay, after] }] };
const turnBody = { ok: true, reply: "Nice to meet you. Where are you from?", replyTh: "ยินดีที่ได้รู้จัก คุณมาจากไหน", correction: null, tipsTh: [], done: false, turnsLeft: 7 };

const clock = { t: 0 };
beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(tapClock, "now").mockImplementation(() => (clock.t += 1000)); // the roleplay's double-tap guard
});

function setup(aiConversation?: boolean, fetchImpl?: typeof fetch) {
  const fetchMock = vi.fn(fetchImpl ?? (async () => new Response(JSON.stringify(turnBody), { status: 200, headers: { "content-type": "application/json" } })));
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
  const props = aiConversation === undefined ? {} : { aiConversation };
  const out = renderWithAudio(<LessonPlayer lesson={lesson} vocab={{}} sink={sink} {...props} />, fakeAudio(true));
  return { ...out, sent, sink, fetchMock };
}
/** innerHTML without React's per-mount useId values, so two mounts of the same screen compare equal. */
const norm = (html: string) => html.replace(/_r_[0-9a-z]+_|«r[0-9a-z]+»|:r[0-9a-z]+:/g, "<id>");
const entry = () => screen.queryByRole("button", { name: "คุยต่อกับ AI" });
const stable = (a: AttemptInput) => ({ exerciseId: a.exerciseId, source: a.source, attemptNo: a.attemptNo, answer: a.answer, drill: a.drill });
// the score and the tags are derived from exactly these fields (gradeExercise here, deriveTags on the server)

/** Every turn answered (one typed, the rest aloud), the first goal ticked, then บันทึกผล. */
async function playRoleplay() {
  await userEvent.click(screen.getByRole("button", { name: "พิมพ์แทน" }));
  await userEvent.type(screen.getByRole("textbox", { name: "พิมพ์คำตอบของคุณ" }), "Yes, I did.");
  await userEvent.click(screen.getByRole("button", { name: "ส่ง" }));
  for (let i = 1; i < roleplay.turns!.length; i++) await userEvent.click(screen.getByRole("button", { name: "พูดแล้ว" }));
  await userEvent.click(screen.getAllByRole("checkbox")[0]);
}
async function save() { await userEvent.click(screen.getByRole("button", { name: "บันทึกผล" })); }

async function chatOnce() {
  await userEvent.click(entry()!);
  await userEvent.type(screen.getByRole("textbox", { name: "ข้อความถึง AI" }), "Hi! I am Nok.");
  await userEvent.click(screen.getByRole("button", { name: "ส่ง" }));
  await screen.findByText("Nice to meet you. Where are you from?");
}

/** The roleplay, the chat if asked, ถัดไป, the speak_answer, ถัดไป, the end; returns the bar's text after the roleplay. */
async function playThrough(chat: boolean) {
  await playRoleplay();
  await save();
  if (chat) await chatOnce();
  const bar = screen.getAllByRole("status")[0].textContent;
  expect(screen.getByRole("button", { name: "ถัดไป" })).toBeEnabled();
  await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
  await userEvent.click(await screen.findByRole("button", { name: "พูดได้" }));
  await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
  expect(await screen.findByRole("heading", { level: 1, name: "จบบทเรียนแล้ว" })).toBeInTheDocument();
  return bar;
}

describe("LessonPlayer: คุยต่อกับ AI", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("flag off: no entry, no request, and the DOM is the same as a player that never heard of the feature", async () => {
    const snapshots: string[][] = [];
    for (const flag of [false, undefined]) {
      const r = setup(flag);
      const html = [norm(r.container.innerHTML)];
      await playRoleplay();
      html.push(norm(r.container.innerHTML));
      await save();
      expect(entry()).toBeNull();
      html.push(norm(r.container.innerHTML));
      expect(r.fetchMock).not.toHaveBeenCalled();
      snapshots.push(html);
      r.unmount();
    }
    expect(snapshots[0]).toEqual(snapshots[1]);
  });

  it("flag on: the screen is the flag-off screen until the answer is saved; the entry appears only after (and sends nothing)", async () => {
    const off = setup(false);
    await playRoleplay();
    const offBefore = norm(off.container.innerHTML);
    off.unmount();
    const on = setup(true);
    await playRoleplay();
    expect(norm(on.container.innerHTML)).toBe(offBefore);
    expect(entry()).toBeNull();
    await save();
    expect(entry()).toBeEnabled();
    expect(on.fetchMock).not.toHaveBeenCalled();
  });

  it("the attempt (answer, so its score and tags), the bar, ถัดไป and the end of the lesson are identical with and without the chat", async () => {
    const without = setup(false);
    const barA = await playThrough(false);
    const a = without.sent.map(stable);
    const callsA = { complete: without.sink.completeLesson.mock.calls.length, review: without.sink.sendReview.mock.calls.length };
    without.unmount();

    const withAi = setup(true);
    const barB = await playThrough(true);
    expect(withAi.fetchMock).toHaveBeenCalledTimes(1);
    expect((withAi.fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(API_CONVERSATION);
    expect(withAi.sent.map(stable)).toEqual(a);
    expect(withAi.sink.sendAttempt).toHaveBeenCalledTimes(2);
    expect(barB).toBe(barA);
    expect({ complete: withAi.sink.completeLesson.mock.calls.length, review: withAi.sink.sendReview.mock.calls.length }).toEqual(callsA);
    expect(a[0]).toMatchObject({ exerciseId: "d173-speak-03", answer: { kind: "roleplay" } });
  });

  it("ถัดไป stays the main action while a call runs, and leaving aborts the call (the transcript is gone)", async () => {
    let seen: AbortSignal | undefined;
    const r = setup(true, (async (_url: unknown, init?: RequestInit) => { seen = init?.signal ?? undefined; return new Promise<Response>(() => {}); }) as typeof fetch);
    await playRoleplay();
    await save();
    await userEvent.click(entry()!);
    await userEvent.type(screen.getByRole("textbox", { name: "ข้อความถึง AI" }), "Hi!");
    await userEvent.click(screen.getByRole("button", { name: "ส่ง" }));
    expect(r.fetchMock).toHaveBeenCalledTimes(1);
    const next = screen.getByRole("button", { name: "ถัดไป" });
    expect(next.className).toContain("bg-accent");
    expect(next).toBeEnabled();
    expect(seen?.aborted).toBe(false);
    await userEvent.click(next);
    expect(seen?.aborted).toBe(true);
    expect(screen.queryByRole("textbox", { name: "ข้อความถึง AI" })).toBeNull();
  });

  it("the call goes straight to the route, never through the offline queue; offline it sends nothing", async () => {
    const r = setup(true);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await playRoleplay();
    await save();
    await userEvent.click(entry()!);
    await userEvent.type(screen.getByRole("textbox", { name: "ข้อความถึง AI" }), "Hi!");
    await userEvent.click(screen.getByRole("button", { name: "ส่ง" }));
    expect(r.fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("ai-chat-error")).toHaveTextContent(/^ต้องใช้อินเทอร์เน็ต/);
    expect(r.sink.sendAttempt).toHaveBeenCalledTimes(1); // the roleplay's own answer, nothing else
    await act(async () => {});
  });
});
