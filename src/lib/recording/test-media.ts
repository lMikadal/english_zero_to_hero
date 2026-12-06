// Test support only: jsdom has no MediaRecorder, no navigator.mediaDevices, no URL.createObjectURL and an <audio> that cannot
// play. `installFakeMedia()` puts controllable fakes in their place; `restore()` (call it in afterEach) takes them out again.
import { vi } from "vitest";

export class FakeTrack {
  stopped = false;
  stop() {
    this.stopped = true;
  }
}

export class FakeStream {
  readonly tracks = [new FakeTrack()];
  getTracks() {
    return this.tracks;
  }
  get live() {
    return this.tracks.some((t) => !t.stopped);
  }
}

type RecorderState = "inactive" | "recording";

export class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  /** What `isTypeSupported` says yes to (Chrome by default); `null` = the method does not exist (old Safari). */
  static supported: string[] | null = ["audio/webm;codecs=opus", "audio/webm"];
  /** What the next stop delivers: false = nothing was recorded (an empty blob). */
  static deliversData = true;

  state: RecorderState = "inactive";
  readonly mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(
    readonly stream: FakeStream,
    readonly options?: { mimeType?: string },
  ) {
    this.mimeType = options?.mimeType ?? "audio/webm";
    FakeMediaRecorder.instances.push(this);
  }

  static isTypeSupported(type: string): boolean {
    return (FakeMediaRecorder.supported ?? []).includes(type);
  }

  start() {
    this.state = "recording";
  }

  /** Like a browser: the last data and `stop` arrive asynchronously. */
  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    const data = new Blob(FakeMediaRecorder.deliversData ? ["sound"] : [], { type: this.mimeType });
    void Promise.resolve().then(() => {
      this.ondataavailable?.({ data });
      this.onstop?.();
    });
  }

  /** The recorder fails mid-recording (a browser `error` event). */
  fail() {
    this.onerror?.();
  }
}

export class FakeAudio {
  static instances: FakeAudio[] = [];
  paused = true;
  currentTime = 0;
  onended: (() => void) | null = null;
  constructor(readonly src: string) {
    FakeAudio.instances.push(this);
  }
  play(): Promise<void> {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  /** Playback reaches the end. */
  end() {
    this.paused = true;
    this.onended?.();
  }
}

type Deferred = { resolve(stream: FakeStream): void; reject(error: unknown): void };

export type FakeMedia = ReturnType<typeof installFakeMedia>;

/**
 * `mic`: what getUserMedia does — "grant" (default, at once), "deny" / "missing" (rejects like the browser), "pending" (the
 * permission prompt stays open until `answer(...)`). `noMediaDevices` / `noRecorder` / `insecure` remove the support.
 */
export function installFakeMedia(opts: { mic?: "grant" | "deny" | "missing" | "pending"; noMediaDevices?: boolean; noRecorder?: boolean; insecure?: boolean } = {}) {
  FakeMediaRecorder.instances = [];
  FakeMediaRecorder.supported = ["audio/webm;codecs=opus", "audio/webm"];
  FakeMediaRecorder.deliversData = true;
  FakeAudio.instances = [];
  const streams: FakeStream[] = [];
  const pending: Deferred[] = [];
  const created: string[] = [];
  const revoked: string[] = [];
  const mic = opts.mic ?? "grant";

  const getUserMedia = vi.fn((constraints: { audio?: boolean }) => {
    void constraints;
    if (mic === "deny") return Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
    if (mic === "missing") return Promise.reject(new DOMException("Requested device not found", "NotFoundError"));
    if (mic === "pending") return new Promise<FakeStream>((resolve, reject) => pending.push({ resolve, reject }));
    const s = new FakeStream();
    streams.push(s);
    return Promise.resolve(s);
  });

  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: opts.noMediaDevices ? undefined : { getUserMedia } });
  if (!opts.noRecorder) vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("isSecureContext", !opts.insecure);
  let n = 0;
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: (b: Blob) => { void b; const u = `blob:fake/${++n}`; created.push(u); return u; } });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: (u: string) => void revoked.push(u) });

  return {
    getUserMedia,
    streams,
    created,
    revoked,
    get recorder(): FakeMediaRecorder | undefined {
      return FakeMediaRecorder.instances.at(-1);
    },
    get audio(): FakeAudio | undefined {
      return FakeAudio.instances.at(-1);
    },
    /** Answers the open permission prompt (mic: "pending"): a stream, or an error to reject with. */
    answer(result: "grant" | DOMException): FakeStream | undefined {
      const d = pending.shift();
      if (!d) throw new Error("no permission prompt is open");
      if (result === "grant") {
        const s = new FakeStream();
        streams.push(s);
        d.resolve(s);
        return s;
      }
      d.reject(result);
      return undefined;
    },
    restore() {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(navigator, "mediaDevices");
      Reflect.deleteProperty(URL, "createObjectURL");
      Reflect.deleteProperty(URL, "revokeObjectURL");
    },
  };
}
