import { act, screen, waitFor } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import { checkpointFixture } from "@/lib/answers/test-content";
import { AudioProvider } from "@/lib/audio/context";
import { CheckpointApp } from "./CheckpointApp";
import { concealedFixture, confirm, DONE_RESPONSE, fakeCheckpointSink, fillIn, nextButton } from "./test-support";
import { displayFromResponse, exerciseIds } from "./view";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/navigation")>()), useRouter: () => ({ refresh }) }));
const fake = vi.hoisted(() => ({ current: null as null | ReturnType<typeof import("./test-support").fakeCheckpointSink> }));
vi.mock("@/lib/offline/http-sink", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/offline/http-sink")>()), getSyncSink: () => ({ ...fake.current!.sink, getState: () => ({ pending: 0, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0 }) }) }));
vi.spyOn(window, "scrollTo").mockImplementation(() => {}); // jsdom has no layout

const all = checkpointFixture.sections.flatMap((s) => s.exercises);
const base = { checkpoint: concealedFixture.checkpoint, vocab: concealedFixture.vocab, resume: null, last: null, completedToday: false, latest: null, practised: [] as string[] };
const mount = (props: Partial<React.ComponentProps<typeof CheckpointApp>> = {}) => renderWithAudio(<CheckpointApp {...base} {...props} />, fakeAudio(true));

beforeEach(() => { refresh.mockClear(); fake.current = fakeCheckpointSink(); localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); vi.spyOn(window, "scrollTo").mockImplementation(() => {}); });

describe("CheckpointApp", () => {
  it("opens on the intro, and the start button opens the first exercise with the whole-set counter", async () => {
    mount();
    expect(screen.getByRole("heading", { level: 1, name: "แบบทดสอบประจำเดือน ครั้งที่ 1" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "เริ่มแบบทดสอบ" }));
    expect(screen.getByText("ข้อ 1 / 16")).toBeInTheDocument();
  });

  it("resume starts at the first unanswered exercise under the stored session id", async () => {
    const ids = exerciseIds(checkpointFixture);
    mount({ resume: { sessionId: "5e2a6c1e-0b53-4a0e-9c43-7d6f1b8e0099", answered: ids.slice(0, 5) } });
    await userEvent.click(screen.getByRole("button", { name: "ทำต่อ (ข้อ 6 / 16)" }));
    expect(screen.getByText("ข้อ 6 / 16")).toBeInTheDocument();
    await fillIn(all[5]);
    await confirm(all[5]);
    expect(fake.current!.sent[0].sessionId).toBe("5e2a6c1e-0b53-4a0e-9c43-7d6f1b8e0099");
    expect(fake.current!.sent[0].exerciseId).toBe(ids[5]);
  });

  it("a retake gets a fresh session and every exercise again", async () => {
    mount({ last: { score: 0.5, passed: false } });
    await userEvent.click(screen.getByRole("button", { name: "สอบอีกครั้ง" }));
    expect(screen.getByText("ข้อ 1 / 16")).toBeInTheDocument();
  });

  it("already taken today: opens on the result and the retake line, with no start button", () => {
    mount({ completedToday: true, latest: displayFromResponse(DONE_RESPONSE) });
    expect(screen.getByRole("heading", { level: 1, name: "ผลแบบทดสอบ ครั้งที่ 1" })).toBeInTheDocument();
    expect(screen.getByText("สอบอีกครั้งได้ตั้งแต่พรุ่งนี้")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /เริ่มแบบทดสอบ|สอบอีกครั้ง|ทำต่อ/ })).toBeNull();
  });

  it("refresh guard: after the sitting is done the page refreshes once, and new server props (taken today, a stored result) keep this sitting's result on screen", async () => {
    const view = mount();
    await userEvent.click(screen.getByRole("button", { name: "เริ่มแบบทดสอบ" }));
    for (const e of all) { await fillIn(e); await confirm(e); await userEvent.click(nextButton()); }
    await screen.findByText("คะแนนรวม 78%");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    // what router.refresh() delivers: the same page, now with the stored result, taken today and nothing to resume
    const stored = displayFromResponse({ ...DONE_RESPONSE, result: { ...DONE_RESPONSE.result, score: 0.5, passed: false } });
    await act(async () => { view.rerender(<CheckpointApp {...base} completedToday latest={stored} />); });
    expect(screen.getByText("คะแนนรวม 78%")).toBeInTheDocument(); // still this sitting's own result
    expect(screen.queryByText("คะแนนรวม 50%")).toBeNull();
    expect(screen.queryByRole("button", { name: "เริ่มแบบทดสอบ" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "ผลแบบทดสอบ ครั้งที่ 1" })).toBeInTheDocument();
  });

  it("the replay ticks follow the server props live (the refresh brings them)", async () => {
    const weak = displayFromResponse({ ...DONE_RESPONSE, result: { ...DONE_RESPONSE.result, score: 0.55, passed: false, skills: DONE_RESPONSE.result.skills.map((s) => (s.skill === "writing" ? { ...s, score: 0.4 } : s)) } });
    const view = mount({ completedToday: true, latest: weak });
    expect(screen.getByRole("link", { name: "เขียน · วันที่ 1" })).toBeInTheDocument();
    await act(async () => { view.rerender(<CheckpointApp {...base} completedToday latest={weak} practised={["1:writing"]} />); });
    expect(screen.getByRole("link", { name: "เขียน · วันที่ 1 ฝึกแล้ว" })).toBeInTheDocument();
  });

  it("after a 409 the fresh-start button opens a new sitting from exercise 1 with a new session id", async () => {
    fake.current = fakeCheckpointSink({ status: "rejected", code: 409 });
    mount();
    await userEvent.click(screen.getByRole("button", { name: "เริ่มแบบทดสอบ" }));
    for (const e of all) { await fillIn(e); await confirm(e); await userEvent.click(nextButton()); }
    const firstSession = fake.current.sent[0].sessionId;
    await userEvent.click(await screen.findByRole("button", { name: "เริ่มทำใหม่" }));
    expect(screen.getByText("ข้อ 1 / 16")).toBeInTheDocument();
    await fillIn(all[0]);
    await confirm(all[0]);
    expect(fake.current.sent.at(-1)!.sessionId).not.toBe(firstSession);
  });

  // Skipped exercises (no English voice, "ข้าม") store nothing on the server: this device remembers them per sitting.
  describe("resume counts the exercises skipped on this device", () => {
    const ids = exerciseIds(checkpointFixture);
    const OPEN = "5e2a6c1e-0b53-4a0e-9c43-7d6f1b8e0099";
    const key = (sessionId: string, afterDay = 30) => `checkpoint-skipped:${afterDay}:${sessionId}`;
    const SOUND = ids.slice(0, 8); // pronunciation, listening, shadowing, repeat_after_me: all show "ข้าม" without a voice

    it("skip on a device with no voice, reload: ทำต่อ goes on after the skipped exercises, which are not asked again", async () => {
      const first = renderWithAudio(<CheckpointApp {...base} />, fakeAudio(false));
      await userEvent.click(screen.getByRole("button", { name: "เริ่มแบบทดสอบ" }));
      for (let i = 0; i < SOUND.length; i++) {
        expect(screen.getByText(`ข้อ ${i + 1} / 16`)).toBeInTheDocument();
        await userEvent.click(await screen.findByRole("button", { name: "ข้าม" }));
      }
      expect(screen.getByText("ข้อ 9 / 16")).toBeInTheDocument();
      await fillIn(all[8]); // speak_answer needs no sound: the one answer the server has
      const sessionId = fake.current!.sent[0].sessionId;
      expect(fake.current!.sent.map((a) => a.exerciseId)).toEqual([ids[8]]);
      first.unmount();

      // the reload: the server knows one answer, nothing about the eight skipped exercises
      fake.current = fakeCheckpointSink();
      renderWithAudio(<CheckpointApp {...base} resume={{ sessionId, answered: [ids[8]] }} />, fakeAudio(false));
      await userEvent.click(screen.getByRole("button", { name: "ทำต่อ (ข้อ 10 / 16)" }));
      expect(screen.getByText("ข้อ 10 / 16")).toBeInTheDocument();
      for (const e of all.slice(9)) { await fillIn(e); await confirm(e); await userEvent.click(nextButton()); }
      await screen.findByText("คะแนนรวม 78%");
      expect(fake.current.sent.map((a) => a.exerciseId)).toEqual(ids.slice(9));
      expect(new Set(fake.current.sent.map((a) => a.sessionId))).toEqual(new Set([sessionId]));
    });

    it("a skip is a skip for the sitting: not asked again even when the device has a voice after the reload", async () => {
      localStorage.setItem(key(OPEN), JSON.stringify(SOUND));
      mount({ resume: { sessionId: OPEN, answered: [ids[8]] } }); // mount() has a voice
      await userEvent.click(screen.getByRole("button", { name: "ทำต่อ (ข้อ 10 / 16)" }));
      expect(screen.getByText("ข้อ 10 / 16")).toBeInTheDocument();
    });

    it("skipped exercises between answered ones: the number is the first exercise neither answered nor skipped", async () => {
      localStorage.setItem(key(OPEN), JSON.stringify([ids[2], ids[3], ids[6]]));
      mount({ resume: { sessionId: OPEN, answered: [ids[0], ids[1], ids[4]] } });
      await userEvent.click(screen.getByRole("button", { name: "ทำต่อ (ข้อ 6 / 16)" }));
      expect(screen.getByText("ข้อ 6 / 16")).toBeInTheDocument();
      await fillIn(all[5]); await confirm(all[5]); await userEvent.click(nextButton());
      expect(screen.getByText("ข้อ 8 / 16")).toBeInTheDocument(); // 7 was skipped before the reload
    });

    it("ids that are not in the checkpoint file are ignored", async () => {
      localStorage.setItem(key(OPEN), JSON.stringify(["d001-pron-01", 7, null, ids[5]]));
      mount({ resume: { sessionId: OPEN, answered: ids.slice(0, 5) } });
      await userEvent.click(screen.getByRole("button", { name: "ทำต่อ (ข้อ 7 / 16)" }));
      expect(screen.getByText("ข้อ 7 / 16")).toBeInTheDocument();
    });

    it.each([
      ["not JSON", "{oops"],
      ["JSON that is not a list", JSON.stringify({ [ids[5]]: true })],
      ["a bare string", JSON.stringify(ids[5])],
      ["an empty value", ""],
    ])("a malformed stored value (%s) changes nothing: the skipped exercises are asked again", async (_, value) => {
      localStorage.setItem(key(OPEN), value);
      mount({ resume: { sessionId: OPEN, answered: ids.slice(0, 5) } });
      await userEvent.click(screen.getByRole("button", { name: "ทำต่อ (ข้อ 6 / 16)" }));
      expect(screen.getByText("ข้อ 6 / 16")).toBeInTheDocument();
    });

    it("storage that throws changes nothing: resume and a new sitting both still work", async () => {
      localStorage.setItem(key(OPEN), JSON.stringify([ids[5]]));
      for (const method of ["getItem", "setItem", "removeItem", "key"] as const) vi.spyOn(Storage.prototype, method).mockImplementation(() => { throw new Error("denied"); });
      vi.spyOn(Storage.prototype, "length", "get").mockImplementation(() => { throw new Error("denied"); });
      mount({ resume: { sessionId: OPEN, answered: ids.slice(0, 5) } });
      await userEvent.click(screen.getByRole("button", { name: "ทำต่อ (ข้อ 6 / 16)" }));
      expect(screen.getByText("ข้อ 6 / 16")).toBeInTheDocument();
    });

    it("the list of another sitting is not used", async () => {
      localStorage.setItem(key("5e2a6c1e-0b53-4a0e-9c43-7d6f1b8e0001"), JSON.stringify([ids[5]]));
      mount({ resume: { sessionId: OPEN, answered: ids.slice(0, 5) } });
      await userEvent.click(screen.getByRole("button", { name: "ทำต่อ (ข้อ 6 / 16)" }));
      expect(screen.getByText("ข้อ 6 / 16")).toBeInTheDocument();
    });

    it("everything that is left was skipped: resume goes straight to the result, one completion for the stored session", async () => {
      localStorage.setItem(key(OPEN), JSON.stringify(SOUND));
      mount({ resume: { sessionId: OPEN, answered: ids.slice(8) } });
      expect(screen.queryByRole("button", { name: /^ทำต่อ/ })).toBeNull(); // never "ข้อ 17 / 16"
      await userEvent.click(screen.getByRole("button", { name: "ดูผล" }));
      await screen.findByText("คะแนนรวม 78%");
      expect(fake.current!.sink.completeCheckpoint).toHaveBeenCalledTimes(1);
      expect(fake.current!.sink.completeCheckpoint).toHaveBeenCalledWith({ afterDay: 30, sessionId: OPEN, completedAt: expect.any(String) });
      expect(fake.current!.sent).toHaveLength(0);
    });

    it("every exercise answered, completion not confirmed yet: ดูผล completes the stored sitting and shows the result", async () => {
      mount({ resume: { sessionId: OPEN, answered: ids } });
      expect(screen.queryByRole("button", { name: /^ทำต่อ/ })).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "ดูผล" }));
      await screen.findByText("คะแนนรวม 78%");
      expect(fake.current!.sink.completeCheckpoint).toHaveBeenCalledTimes(1);
      expect(fake.current!.sink.completeCheckpoint).toHaveBeenCalledWith({ afterDay: 30, sessionId: OPEN, completedAt: expect.any(String) });
    });

    it("hydration: the server render cannot see the device's skips (a ทำต่อ number), the browser corrects the button to ดูผล", async () => {
      localStorage.setItem(key(OPEN), JSON.stringify(SOUND));
      const app = <AudioProvider source={fakeAudio(true)}><CheckpointApp {...base} resume={{ sessionId: OPEN, answered: ids.slice(8) }} /></AudioProvider>;
      const host = document.createElement("div");
      document.body.append(host);
      host.innerHTML = renderToString(app);
      expect(host.textContent).toContain("ทำต่อ (ข้อ 1 / 16)"); // what the server sends: stored answers only
      const errors = vi.spyOn(console, "error");
      let root: ReturnType<typeof hydrateRoot>;
      await act(async () => { root = hydrateRoot(host, app); });
      expect(screen.getByRole("button", { name: "ดูผล" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^ทำต่อ/ })).toBeNull();
      expect(errors).not.toHaveBeenCalled(); // no hydration mismatch
      await act(async () => { root.unmount(); });
      host.remove();
    });

    it("no sitting to resume (never answered, or older than 24 hours): a new sitting asks everything, and the old lists of this checkpoint are dropped", async () => {
      localStorage.setItem(key(OPEN), JSON.stringify(ids));
      localStorage.setItem(key(OPEN, 60), JSON.stringify(["c060-pron-01"]));
      localStorage.setItem("something-else", "kept");
      mount({ resume: null });
      await userEvent.click(screen.getByRole("button", { name: "เริ่มแบบทดสอบ" }));
      expect(screen.getByText("ข้อ 1 / 16")).toBeInTheDocument();
      expect(localStorage.getItem(key(OPEN))).toBeNull();
      expect(localStorage.getItem(key(OPEN, 60))).not.toBeNull(); // another checkpoint's open sitting keeps its list
      expect(localStorage.getItem("something-else")).toBe("kept");
    });

    it("resuming drops the lists of other sittings of this checkpoint and keeps its own", async () => {
      const other = key("5e2a6c1e-0b53-4a0e-9c43-7d6f1b8e0001");
      localStorage.setItem(other, JSON.stringify([ids[9]]));
      localStorage.setItem(key(OPEN), JSON.stringify([ids[5]]));
      mount({ resume: { sessionId: OPEN, answered: ids.slice(0, 5) } });
      await userEvent.click(screen.getByRole("button", { name: "ทำต่อ (ข้อ 7 / 16)" }));
      expect(localStorage.getItem(other)).toBeNull();
      expect(JSON.parse(localStorage.getItem(key(OPEN))!)).toEqual([ids[5]]);
    });

    it("a fresh start after a 409 drops the list of the refused sitting", async () => {
      fake.current = fakeCheckpointSink({ status: "rejected", code: 409 });
      localStorage.setItem(key(OPEN), JSON.stringify(SOUND));
      mount({ resume: { sessionId: OPEN, answered: ids.slice(8) } });
      await userEvent.click(screen.getByRole("button", { name: "ดูผล" }));
      await userEvent.click(await screen.findByRole("button", { name: "เริ่มทำใหม่" }));
      expect(screen.getByText("ข้อ 1 / 16")).toBeInTheDocument();
      expect(localStorage.getItem(key(OPEN))).toBeNull();
    });
  });
});
