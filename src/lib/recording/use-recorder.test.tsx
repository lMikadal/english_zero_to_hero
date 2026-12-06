import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_RECORDING_SECONDS } from "./state";
import { FakeMediaRecorder, installFakeMedia, type FakeMedia } from "./test-media";
import { useRecorder } from "./use-recorder";

let media: FakeMedia;
afterEach(() => {
  media.restore();
  vi.useRealTimers();
});

/** Lets the promise callbacks (getUserMedia, the recorder's stop event) run. */
const settle = () => act(async () => {});

async function recording() {
  const view = renderHook(() => useRecorder());
  act(() => view.result.current.start());
  await settle();
  return view;
}

async function recorded() {
  const view = await recording();
  act(() => view.result.current.stop());
  await settle();
  return view;
}

describe("useRecorder: the happy path", () => {
  beforeEach(() => {
    media = installFakeMedia();
  });

  it("starts idle and asks for the microphone (audio only) on start", async () => {
    const { result } = renderHook(() => useRecorder());
    expect(result.current.state).toEqual({ phase: "idle" });
    act(() => result.current.start());
    expect(result.current.state).toEqual({ phase: "asking" });
    expect(media.getUserMedia).toHaveBeenCalledWith({ audio: true });
    await settle();
    expect(result.current.state).toEqual({ phase: "recording", seconds: 0 });
    expect(media.recorder?.state).toBe("recording");
  });

  it("records with the supported mime type", async () => {
    await recording();
    expect(media.recorder?.options).toEqual({ mimeType: "audio/webm;codecs=opus" });
  });

  it("lets the browser choose when no listed type is supported (and when isTypeSupported is missing)", async () => {
    const view = renderHook(() => useRecorder());
    FakeMediaRecorder.supported = null;
    act(() => view.result.current.start());
    await settle();
    expect(media.recorder?.options).toBeUndefined();
  });

  it("stop: finishing, then recorded with a blob URL; the microphone is released at once", async () => {
    const { result } = await recording();
    act(() => result.current.stop());
    expect(result.current.state.phase).toBe("finishing");
    expect(media.streams[0].live).toBe(false);
    await settle();
    expect(result.current.state).toEqual({ phase: "recorded", seconds: 0, playing: false });
    expect(media.created).toHaveLength(1);
  });

  it("counts the seconds while recording", async () => {
    vi.useFakeTimers();
    const { result } = await recording();
    act(() => vi.advanceTimersByTime(3000));
    expect(result.current.state).toEqual({ phase: "recording", seconds: 3 });
  });

  it(`stops by itself after ${MAX_RECORDING_SECONDS} seconds`, async () => {
    vi.useFakeTimers();
    const { result } = await recording();
    act(() => vi.advanceTimersByTime(MAX_RECORDING_SECONDS * 1000));
    await settle();
    expect(result.current.state).toEqual({ phase: "recorded", seconds: MAX_RECORDING_SECONDS, playing: false });
    expect(media.streams[0].live).toBe(false);
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current.state).toEqual({ phase: "recorded", seconds: MAX_RECORDING_SECONDS, playing: false });
  });

  it("plays the recording from its URL, stops it on a second tap, and notices the end", async () => {
    const { result } = await recorded();
    act(() => result.current.togglePlay());
    expect(media.audio?.src).toBe(media.created[0]);
    expect(media.audio?.paused).toBe(false);
    expect(result.current.state).toMatchObject({ phase: "recorded", playing: true });
    act(() => result.current.togglePlay());
    expect(media.audio?.paused).toBe(true);
    expect(result.current.state).toMatchObject({ playing: false });
    act(() => result.current.togglePlay());
    expect(media.audio?.currentTime).toBe(0);
    act(() => media.audio?.end());
    expect(result.current.state).toMatchObject({ playing: false });
  });

  it("a failed play() is not stuck in playing", async () => {
    const { result } = await recorded();
    act(() => result.current.togglePlay());
    const audio = media.audio!;
    audio.play = () => Promise.reject(new DOMException("", "NotAllowedError"));
    act(() => result.current.togglePlay()); // stop
    act(() => result.current.togglePlay()); // play again: rejected
    await settle();
    expect(result.current.state).toMatchObject({ playing: false });
  });

  it("silence() stops my playback", async () => {
    const { result } = await recorded();
    act(() => result.current.togglePlay());
    act(() => result.current.silence());
    expect(media.audio?.paused).toBe(true);
    expect(result.current.state).toMatchObject({ playing: false });
  });

  it("silence() while recording stops the recording (keeps what was said)", async () => {
    const { result } = await recording();
    act(() => result.current.silence());
    await settle();
    expect(result.current.state.phase).toBe("recorded");
    expect(media.streams[0].live).toBe(false);
  });

  it("a retake throws the old recording away (URL revoked, playback stopped) and asks again", async () => {
    const { result } = await recorded();
    act(() => result.current.togglePlay());
    act(() => result.current.start());
    expect(media.revoked).toEqual([media.created[0]]);
    expect(media.audio?.paused).toBe(true);
    expect(result.current.state).toEqual({ phase: "asking" });
    await settle();
    expect(result.current.state.phase).toBe("recording");
    expect(media.getUserMedia).toHaveBeenCalledTimes(2);
  });

  it("unmount while recording: microphone released, recorder stopped, nothing saved", async () => {
    const view = await recording();
    const recorder = media.recorder!;
    view.unmount();
    await settle();
    expect(media.streams[0].live).toBe(false);
    expect(recorder.state).toBe("inactive");
    expect(media.created).toEqual([]);
  });

  it("unmount after recording: the URL is revoked and playback stopped", async () => {
    const view = await recorded();
    act(() => view.result.current.togglePlay());
    view.unmount();
    expect(media.revoked).toEqual(media.created);
    expect(media.audio?.paused).toBe(true);
  });

  it("an empty recording is a recorder failure", async () => {
    const { result } = await recording();
    FakeMediaRecorder.deliversData = false;
    act(() => result.current.stop());
    await settle();
    expect(result.current.state).toEqual({ phase: "failed", failure: "error" });
    expect(media.created).toEqual([]);
  });

  it("a recorder error fails and releases the microphone", async () => {
    const { result } = await recording();
    act(() => media.recorder?.fail());
    expect(result.current.state).toEqual({ phase: "failed", failure: "error" });
    expect(media.streams[0].live).toBe(false);
    await settle();
    expect(result.current.state).toEqual({ phase: "failed", failure: "error" });
  });

  it("a recorder that cannot be created fails and releases the microphone", async () => {
    const view = renderHook(() => useRecorder());
    vi.stubGlobal("MediaRecorder", class { static isTypeSupported = () => true; constructor() { throw new DOMException("", "NotSupportedError"); } });
    act(() => view.result.current.start());
    await settle();
    expect(view.result.current.state).toEqual({ phase: "failed", failure: "error" });
    expect(media.streams[0].live).toBe(false);
  });
});

describe("useRecorder: permission", () => {
  it("denied", async () => {
    media = installFakeMedia({ mic: "deny" });
    const { result } = renderHook(() => useRecorder());
    act(() => result.current.start());
    await settle();
    expect(result.current.state).toEqual({ phase: "failed", failure: "denied" });
  });

  it("no microphone", async () => {
    media = installFakeMedia({ mic: "missing" });
    const { result } = renderHook(() => useRecorder());
    act(() => result.current.start());
    await settle();
    expect(result.current.state).toEqual({ phase: "failed", failure: "no-mic" });
  });

  it("a retry after a denial asks again", async () => {
    media = installFakeMedia({ mic: "pending" });
    const { result } = renderHook(() => useRecorder());
    act(() => result.current.start());
    await act(async () => void media.answer(new DOMException("", "NotAllowedError")));
    expect(result.current.state).toEqual({ phase: "failed", failure: "denied" });
    act(() => result.current.start());
    expect(result.current.state).toEqual({ phase: "asking" });
    await act(async () => void media.answer("grant"));
    expect(result.current.state.phase).toBe("recording");
  });

  it("silence() while the prompt is open (the learner played the original instead): back to idle, a late grant records nothing", async () => {
    media = installFakeMedia({ mic: "pending" });
    const { result } = renderHook(() => useRecorder());
    act(() => result.current.start());
    act(() => result.current.silence());
    expect(result.current.state).toEqual({ phase: "idle" });
    let stream;
    await act(async () => void (stream = media.answer("grant")));
    expect(stream!.live).toBe(false);
    expect(media.recorder).toBeUndefined();
    expect(result.current.state).toEqual({ phase: "idle" });
  });

  it("unmounted while the prompt is open: a late grant is released at once and starts nothing", async () => {
    media = installFakeMedia({ mic: "pending" });
    const view = renderHook(() => useRecorder());
    act(() => view.result.current.start());
    view.unmount();
    let stream;
    await act(async () => void (stream = media.answer("grant")));
    expect(stream!.live).toBe(false);
    expect(media.recorder).toBeUndefined();
  });
});

describe("useRecorder: no support", () => {
  it("no mediaDevices: unsupported, nothing asked", () => {
    media = installFakeMedia({ noMediaDevices: true });
    const { result } = renderHook(() => useRecorder());
    act(() => result.current.start());
    expect(result.current.state).toEqual({ phase: "failed", failure: "unsupported" });
  });

  it("no MediaRecorder: unsupported, the microphone is not even asked for", () => {
    media = installFakeMedia({ noRecorder: true });
    vi.stubGlobal("MediaRecorder", undefined);
    const { result } = renderHook(() => useRecorder());
    act(() => result.current.start());
    expect(result.current.state).toEqual({ phase: "failed", failure: "unsupported" });
    expect(media.getUserMedia).not.toHaveBeenCalled();
  });

  it("an insecure page (http on another host)", () => {
    media = installFakeMedia({ insecure: true, noMediaDevices: true });
    const { result } = renderHook(() => useRecorder());
    act(() => result.current.start());
    expect(result.current.state).toEqual({ phase: "failed", failure: "insecure" });
  });
});
