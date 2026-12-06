"use client";
// The side effects of Record & Compare: the microphone (getUserMedia), MediaRecorder, the object URL and the <audio> that plays
// the learner's own recording. The state machine is state.ts. Everything stays in this browser tab's memory: nothing is uploaded
// or written anywhere, and the recording is gone when the component unmounts (the next exercise, another word).
// Released as early as possible: the microphone when recording stops (or fails, or the component unmounts), the URL on a
// retake and on unmount. A getUserMedia answer that arrives after a retake or unmount is released at once (`session`).
import { useCallback, useEffect, useReducer, useRef } from "react";
import { pickMimeType } from "./mime";
import { INITIAL, MAX_RECORDING_SECONDS, classifyMicError, recorderReducer, recordingSupport, type RecorderState } from "./state";

export type Recorder = {
  state: RecorderState;
  /** Record (again): throws any earlier recording away and asks for the microphone. */
  start(): void;
  /** Stop recording; the recording becomes playable when the recorder delivers its data. */
  stop(): void;
  /** Play the recording from the start, or stop it if it is playing. */
  togglePlay(): void;
  /** Something else is about to make a sound: stop recording and stop my playback. */
  silence(): void;
};

const stopTracks = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop());

/** Plays from the start; `done` when it ends or cannot play (autoplay policy, a broken file). */
function playFromStart(a: HTMLAudioElement, done: () => void) {
  a.onended = done;
  a.currentTime = 0;
  a.play().catch(done);
}

export function useRecorder(): Recorder {
  const [state, dispatch] = useReducer(recorderReducer, INITIAL);
  const session = useRef(0);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const url = useRef<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const ticker = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const elapsed = useRef(0);
  const startedAt = useRef(0);
  const asking = useRef(false); // getUserMedia not answered yet

  const clearTimers = useCallback(() => {
    clearInterval(ticker.current);
    ticker.current = undefined;
  }, []);

  const releaseMic = useCallback(() => {
    if (stream.current) stopTracks(stream.current);
    stream.current = null;
  }, []);

  const pauseMine = useCallback(() => {
    if (!audio.current) return;
    audio.current.pause();
    dispatch({ type: "played" });
  }, []);

  /** Ends everything of the current session: recorder (its data ignored), microphone, timers, playback, URL. */
  const abandon = useCallback(() => {
    session.current += 1;
    asking.current = false;
    clearTimers();
    const r = recorder.current;
    recorder.current = null;
    if (r && r.state !== "inactive") r.stop(); // its handlers check the session and do nothing
    releaseMic();
    if (audio.current) {
      audio.current.onended = null;
      audio.current.pause();
      audio.current = null;
    }
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  }, [clearTimers, releaseMic]);

  const stop = useCallback(() => {
    const r = recorder.current;
    if (!r || r.state === "inactive") return;
    clearTimers();
    dispatch({ type: "stop" });
    r.stop();
    releaseMic();
  }, [clearTimers, releaseMic]);

  const start = useCallback(() => {
    const failure = recordingSupport({
      secure: globalThis.isSecureContext !== false,
      mediaDevices: typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function",
      mediaRecorder: typeof MediaRecorder !== "undefined",
    });
    if (failure) {
      dispatch({ type: "fail", failure });
      return;
    }
    abandon();
    const mine = session.current;
    dispatch({ type: "ask" });
    asking.current = true;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(
      (s) => {
        if (mine !== session.current) {
          stopTracks(s); // answered after a retake, a cancel or unmount
          return;
        }
        asking.current = false;
        stream.current = s;
        const mime = pickMimeType(typeof MediaRecorder.isTypeSupported === "function" ? (t) => MediaRecorder.isTypeSupported(t) : undefined);
        let r: MediaRecorder;
        try {
          r = new MediaRecorder(s, mime ? { mimeType: mime } : undefined);
          const chunks: Blob[] = [];
          r.ondataavailable = (e) => {
            if (e.data.size > 0) chunks.push(e.data);
          };
          r.onstop = () => {
            if (mine !== session.current) return;
            recorder.current = null;
            clearTimers();
            releaseMic();
            const blob = new Blob(chunks, { type: r.mimeType || mime || "" });
            if (blob.size === 0) {
              dispatch({ type: "fail", failure: "error" });
              return;
            }
            url.current = URL.createObjectURL(blob);
            dispatch({ type: "saved" });
          };
          r.onerror = () => {
            if (mine !== session.current) return;
            abandon();
            dispatch({ type: "fail", failure: "error" });
          };
          r.start();
        } catch {
          releaseMic();
          dispatch({ type: "fail", failure: "error" });
          return;
        }
        recorder.current = r;
        dispatch({ type: "granted" });
        elapsed.current = 0;
        startedAt.current = Date.now();
        // one timer for the clock and the limit, so the shown time reaches the maximum exactly when it stops
        ticker.current = setInterval(() => {
          elapsed.current += 1;
          dispatch({ type: "tick" });
          // the wall clock too: a throttled tab ticks late, and the recording must not outgrow the limit unnoticed
          if (elapsed.current >= MAX_RECORDING_SECONDS || Date.now() - startedAt.current >= MAX_RECORDING_SECONDS * 1000) stop();
        }, 1000);
      },
      (e: unknown) => {
        if (mine !== session.current) return;
        asking.current = false;
        dispatch({ type: "fail", failure: classifyMicError(e) });
      },
    );
  }, [abandon, clearTimers, releaseMic, stop]);

  const playing = state.phase === "recorded" && state.playing;
  const togglePlay = useCallback(() => {
    if (!url.current) return;
    if (playing) {
      pauseMine();
      return;
    }
    audio.current ??= new Audio(url.current);
    dispatch({ type: "play" });
    playFromStart(audio.current, () => dispatch({ type: "played" }));
  }, [playing, pauseMine]);

  const silence = useCallback(() => {
    if (asking.current) {
      // The learner chose to listen while the permission prompt was open: a grant that comes now must not record the original.
      abandon();
      dispatch({ type: "discard" });
      return;
    }
    stop();
    pauseMine();
  }, [abandon, stop, pauseMine]);

  useEffect(() => abandon, [abandon]);

  return { state, start, stop, togglePlay, silence };
}
