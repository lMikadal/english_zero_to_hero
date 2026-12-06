// Record & Compare: the state machine of the "อัดเสียงของฉัน" block. Pure and client-safe; the side effects (microphone,
// MediaRecorder, object URL, <audio>) live in use-recorder.ts. Nothing here is uploaded or stored: v1 keeps the recording in
// the browser's memory for the current exercise only.

/** One limit for every use (a sentence, a word): a forgotten recording stops by itself. */
export const MAX_RECORDING_SECONDS = 30;

export type RecordFailure =
  | "unsupported" // no MediaRecorder or no navigator.mediaDevices
  | "insecure" // not https / localhost: the browser hides the microphone
  | "denied" // the learner (or a policy) refused the microphone
  | "no-mic" // no input device
  | "error"; // the recorder failed, or nothing was recorded

export type RecorderState =
  | { phase: "idle" }
  | { phase: "asking" } // waiting for getUserMedia (the permission prompt)
  | { phase: "recording"; seconds: number }
  | { phase: "finishing"; seconds: number } // stopped, waiting for the recorder's last data
  | { phase: "recorded"; seconds: number; playing: boolean }
  | { phase: "failed"; failure: RecordFailure };

export type RecorderEvent =
  | { type: "ask" }
  | { type: "granted" }
  | { type: "tick" }
  | { type: "stop" }
  | { type: "saved" }
  | { type: "fail"; failure: RecordFailure }
  | { type: "play" }
  | { type: "played" }
  | { type: "discard" };

export const INITIAL: RecorderState = { phase: "idle" };

export function recorderReducer(state: RecorderState, event: RecorderEvent): RecorderState {
  switch (event.type) {
    case "ask":
      return state.phase === "idle" || state.phase === "recorded" || state.phase === "failed" ? { phase: "asking" } : state;
    case "granted":
      return state.phase === "asking" ? { phase: "recording", seconds: 0 } : state;
    case "tick":
      return state.phase === "recording" ? { phase: "recording", seconds: Math.min(state.seconds + 1, MAX_RECORDING_SECONDS) } : state;
    case "stop":
      return state.phase === "recording" ? { phase: "finishing", seconds: state.seconds } : state;
    case "saved":
      return state.phase === "recording" || state.phase === "finishing" ? { phase: "recorded", seconds: state.seconds, playing: false } : state;
    case "fail":
      return { phase: "failed", failure: event.failure };
    case "play":
      return state.phase === "recorded" ? { ...state, playing: true } : state;
    case "played":
      return state.phase === "recorded" && state.playing ? { ...state, playing: false } : state;
    case "discard":
      return INITIAL;
  }
}

/** Whether trying again can help (the learner can allow the microphone, plug one in, or the recorder may work next time). */
export const canRetry = (failure: RecordFailure): boolean => failure === "denied" || failure === "no-mic" || failure === "error";

/** What a getUserMedia rejection means for the learner. */
export function classifyMicError(error: unknown): RecordFailure {
  const name = error instanceof Error || error instanceof DOMException ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "no-mic";
    default:
      return "error";
  }
}

/** Checked on the tap, not at render (the server has none of these): `null` = recording can be tried. */
export function recordingSupport(env: { secure: boolean; mediaDevices: boolean; mediaRecorder: boolean }): RecordFailure | null {
  if (!env.secure) return "insecure";
  if (!env.mediaDevices || !env.mediaRecorder) return "unsupported";
  return null;
}
