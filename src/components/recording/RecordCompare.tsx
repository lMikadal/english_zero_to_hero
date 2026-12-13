"use client";
// "อัดเสียงของฉัน": record yourself, then listen to it next to the original's own listen buttons (Record & Compare, v1).
// Optional help: it never answers, grades or stores anything; the recording stays in this tab's memory and is thrown away
// when `resetKey` changes (the next exercise, another word) or the block unmounts. Must sit inside a <PlaybackScope> (it
// renders nothing otherwise) so the original and the learner's recording never play at the same time.
// Layout: one main button whose label follows the state (focus stays on it), a second button only once there is a recording,
// and a status line that is always there: the block keeps its height while recording, so nothing under it moves.
import { useEffect, useId, useRef } from "react";
import { CHIP, ICON_GLYPH } from "@/components/ui/button-styles";
import { useAudio } from "@/lib/audio/context";
import { usePlaybackScope } from "@/lib/recording/playback-scope";
import { MAX_RECORDING_SECONDS, canRetry, type RecordFailure, type RecorderState } from "@/lib/recording/state";
import { useRecorder } from "@/lib/recording/use-recorder";

export const PRIVACY_NOTE = "เสียงที่อัดอยู่ในเครื่องนี้เท่านั้น ไม่ถูกบันทึก";

const FAILURE: Record<RecordFailure, string> = {
  unsupported: "อุปกรณ์นี้อัดเสียงไม่ได้ ฝึกพูดต่อได้ตามปกติ",
  insecure: "อัดเสียงไม่ได้ เพราะหน้านี้เปิดผ่านการเชื่อมต่อที่ไม่ปลอดภัย ให้เปิดแอปจากลิงก์ที่ใช้ประจำ",
  denied: "ยังไม่ได้อนุญาตให้ใช้ไมโครโฟน: เปิดสิทธิ์ไมโครโฟนให้เว็บนี้ (แตะรูปแม่กุญแจข้างช่องที่อยู่เว็บ หรือในการตั้งค่าของเครื่อง) แล้วกด ลองอีกครั้ง",
  "no-mic": "ไม่พบไมโครโฟนในเครื่องนี้ ต่อไมโครโฟนแล้วกด ลองอีกครั้ง",
  error: "อัดเสียงไม่สำเร็จ ลองอีกครั้ง",
};

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function statusText(state: RecorderState, compare: boolean): string {
  switch (state.phase) {
    case "idle": return "";
    case "asking": return "กำลังขอใช้ไมโครโฟน…";
    case "recording": return "กำลังอัดเสียง";
    case "finishing": return "กำลังเตรียมเสียง…";
    case "recorded":
      if (state.playing) return "กำลังเล่นเสียงของฉัน";
      return compare ? "อัดแล้ว ฟังสลับกับเสียงต้นฉบับได้" : "อัดแล้ว";
    case "failed": return FAILURE[state.failure];
  }
}

const STOP_CHIP = `${CHIP} border-bad/40 bg-bad-soft text-bad-fg`;

/** `resetKey`: what is being practised (the text, the word); a new one discards the recording. `compare`: there is an original to compare with. */
export function RecordCompare({ resetKey, compare = true }: { resetKey: string; compare?: boolean }) {
  const scope = usePlaybackScope();
  if (!scope) return null;
  return <RecordBlock key={resetKey} compare={compare} />;
}

function RecordBlock({ compare }: { compare: boolean }) {
  const rec = useRecorder();
  const { source } = useAudio();
  const scope = usePlaybackScope();
  const main = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const { state, silence } = rec;

  useEffect(() => scope?.onOriginalPlay(silence), [scope, silence]);

  const record = () => {
    source.stop(); // the microphone must not pick up the original
    rec.start();
  };
  const retake = () => {
    main.current?.focus(); // the retake button disappears; keep focus on the main one
    record();
  };
  const playMine = () => {
    source.stop();
    rec.togglePlay();
  };

  const failed = state.phase === "failed" ? state.failure : null;
  const mainButton = (() => {
    switch (state.phase) {
      case "idle": return { label: "อัดเสียง", icon: "●", onClick: record, disabled: false, cls: CHIP };
      case "asking": return { label: "อัดเสียง", icon: "●", onClick: record, disabled: true, cls: CHIP };
      case "recording": return { label: "หยุด", icon: "■", onClick: rec.stop, disabled: false, cls: STOP_CHIP };
      case "finishing": return { label: "หยุด", icon: "■", onClick: rec.stop, disabled: true, cls: STOP_CHIP };
      case "recorded":
        return state.playing
          ? { label: "หยุดฟัง", icon: "■", onClick: playMine, disabled: false, cls: CHIP }
          : { label: "ฟังเสียงของฉัน", icon: "▶︎", onClick: playMine, disabled: false, cls: CHIP };
      case "failed": return canRetry(state.failure) ? { label: "ลองอีกครั้ง", icon: "", onClick: record, disabled: false, cls: CHIP } : null;
    }
  })();
  const seconds = state.phase === "recording" || state.phase === "finishing" ? state.seconds : null;

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2 rounded-[20px] border border-line bg-card px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={titleId} className="text-[15px] font-semibold text-fg">อัดเสียงของฉัน</h2>
        {seconds !== null ? (
          <span role="timer" className="shrink-0 text-sm font-medium tabular-nums text-bad-fg">
            <span aria-hidden="true">{"● "}</span>{`${clock(seconds)} / ${clock(MAX_RECORDING_SECONDS)}`}
          </span>
        ) : null}
      </div>
      {mainButton ? (
        <div className="flex flex-wrap gap-2">
          {/* aria-disabled, not disabled: a disabled button loses the keyboard focus, and it would not come back */}
          <button ref={main} type="button" className={`${mainButton.cls} aria-disabled:opacity-60`} aria-disabled={mainButton.disabled || undefined} onClick={mainButton.disabled ? undefined : mainButton.onClick}>
            {mainButton.icon ? <span aria-hidden="true" className={ICON_GLYPH}>{mainButton.icon}</span> : null}
            {mainButton.label}
          </button>
          {state.phase === "recorded" ? <button type="button" className={CHIP} onClick={retake}>อัดใหม่</button> : null}
        </div>
      ) : null}
      <p role="status" className={`min-h-[1.625em] text-sm leading-relaxed ${failed ? "text-hint-fg" : "text-muted"}`}>{statusText(state, compare)}</p>
      <p className="text-sm text-muted">{PRIVACY_NOTE}</p>
    </section>
  );
}
