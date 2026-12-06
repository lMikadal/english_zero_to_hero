import { describe, expect, it } from "vitest";
import { pickMimeType } from "./mime";
import {
  INITIAL, MAX_RECORDING_SECONDS, canRetry, classifyMicError, recorderReducer, recordingSupport, type RecorderEvent, type RecorderState,
} from "./state";

const run = (events: RecorderEvent[], from: RecorderState = INITIAL) => events.reduce(recorderReducer, from);

describe("recorderReducer", () => {
  it("idle → asking → recording → finishing → recorded", () => {
    expect(run([{ type: "ask" }])).toEqual({ phase: "asking" });
    expect(run([{ type: "ask" }, { type: "granted" }])).toEqual({ phase: "recording", seconds: 0 });
    expect(run([{ type: "ask" }, { type: "granted" }, { type: "tick" }, { type: "tick" }, { type: "stop" }])).toEqual({ phase: "finishing", seconds: 2 });
    expect(run([{ type: "ask" }, { type: "granted" }, { type: "tick" }, { type: "stop" }, { type: "saved" }])).toEqual({ phase: "recorded", seconds: 1, playing: false });
  });

  it("a recording that ends by itself (the device stopped) is saved straight from recording", () => {
    expect(run([{ type: "ask" }, { type: "granted" }, { type: "tick" }, { type: "saved" }])).toEqual({ phase: "recorded", seconds: 1, playing: false });
  });

  it("the seconds never pass the maximum", () => {
    const ticks: RecorderEvent[] = Array.from({ length: MAX_RECORDING_SECONDS + 5 }, () => ({ type: "tick" }));
    expect(run([{ type: "ask" }, { type: "granted" }, ...ticks])).toEqual({ phase: "recording", seconds: MAX_RECORDING_SECONDS });
  });

  it("play and played toggle `playing` only on a recording", () => {
    const recorded = run([{ type: "ask" }, { type: "granted" }, { type: "saved" }]);
    expect(run([{ type: "play" }], recorded)).toEqual({ phase: "recorded", seconds: 0, playing: true });
    expect(run([{ type: "play" }, { type: "played" }], recorded)).toEqual({ phase: "recorded", seconds: 0, playing: false });
    expect(run([{ type: "play" }])).toEqual(INITIAL);
    expect(run([{ type: "played" }])).toEqual(INITIAL);
  });

  it("asking again from a recording or a failure starts over", () => {
    const recorded = run([{ type: "ask" }, { type: "granted" }, { type: "saved" }]);
    expect(run([{ type: "ask" }], recorded)).toEqual({ phase: "asking" });
    expect(run([{ type: "fail", failure: "denied" }, { type: "ask" }])).toEqual({ phase: "asking" });
  });

  it("asking is ignored while a recording is under way", () => {
    const recording = run([{ type: "ask" }, { type: "granted" }]);
    expect(run([{ type: "ask" }], recording)).toBe(recording);
  });

  it("events that do not belong to the phase change nothing", () => {
    expect(run([{ type: "granted" }])).toEqual(INITIAL);
    expect(run([{ type: "tick" }])).toEqual(INITIAL);
    expect(run([{ type: "stop" }])).toEqual(INITIAL);
    expect(run([{ type: "saved" }])).toEqual(INITIAL);
  });

  it("every failure is a failed phase, from any phase", () => {
    for (const failure of ["unsupported", "insecure", "denied", "no-mic", "error"] as const) {
      expect(run([{ type: "fail", failure }])).toEqual({ phase: "failed", failure });
      expect(run([{ type: "ask" }, { type: "fail", failure }])).toEqual({ phase: "failed", failure });
      expect(run([{ type: "ask" }, { type: "granted" }, { type: "fail", failure }])).toEqual({ phase: "failed", failure });
    }
  });

  it("discard goes back to idle", () => {
    expect(run([{ type: "ask" }, { type: "granted" }, { type: "saved" }, { type: "discard" }])).toEqual(INITIAL);
  });
});

describe("canRetry", () => {
  it("a retry can help when permission, the microphone or the recorder failed, not when the device cannot record", () => {
    expect(canRetry("denied")).toBe(true);
    expect(canRetry("no-mic")).toBe(true);
    expect(canRetry("error")).toBe(true);
    expect(canRetry("unsupported")).toBe(false);
    expect(canRetry("insecure")).toBe(false);
  });
});

describe("classifyMicError", () => {
  it("maps the getUserMedia errors", () => {
    expect(classifyMicError(new DOMException("", "NotAllowedError"))).toBe("denied");
    expect(classifyMicError(new DOMException("", "SecurityError"))).toBe("denied");
    expect(classifyMicError(new DOMException("", "NotFoundError"))).toBe("no-mic");
    expect(classifyMicError(new DOMException("", "OverconstrainedError"))).toBe("no-mic");
    expect(classifyMicError(new DOMException("", "NotReadableError"))).toBe("error");
    expect(classifyMicError(new Error("boom"))).toBe("error");
    expect(classifyMicError("weird")).toBe("error");
  });
});

describe("recordingSupport", () => {
  it("an insecure page first (the browser hides the microphone there), then a missing API", () => {
    expect(recordingSupport({ secure: false, mediaDevices: false, mediaRecorder: false })).toBe("insecure");
    expect(recordingSupport({ secure: true, mediaDevices: false, mediaRecorder: true })).toBe("unsupported");
    expect(recordingSupport({ secure: true, mediaDevices: true, mediaRecorder: false })).toBe("unsupported");
    expect(recordingSupport({ secure: true, mediaDevices: true, mediaRecorder: true })).toBeNull();
  });
});

describe("pickMimeType", () => {
  it("webm/opus where it is supported (Chrome, Android)", () => {
    expect(pickMimeType((t) => t.startsWith("audio/webm"))).toBe("audio/webm;codecs=opus");
  });
  it("mp4 on iOS Safari", () => {
    expect(pickMimeType((t) => t === "audio/mp4")).toBe("audio/mp4");
  });
  it("plain webm when opus is not named", () => {
    expect(pickMimeType((t) => t === "audio/webm")).toBe("audio/webm");
  });
  it("no choice (the browser's default) when nothing listed is supported or the check does not exist", () => {
    expect(pickMimeType(() => false)).toBeUndefined();
    expect(pickMimeType(undefined)).toBeUndefined();
  });
});
