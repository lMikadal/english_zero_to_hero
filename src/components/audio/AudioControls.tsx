"use client";
// Audio UI shared by the sound-based exercises. `useExerciseAudio` decides once per exercise whether sound works;
// `PlayButtons` play a text (normal and 0.75x); `AudioFallback` is what the learner gets when there is no sound.
import { useCallback, useEffect, useRef, useState } from "react";
import { AudioUnavailableError } from "@/lib/audio/source";
import { useAudio } from "@/lib/audio/context";
import { CHIP, ICON_GLYPH } from "@/components/ui/button-styles";

export type ExerciseAudio = {
  /** True until `canPlay` has answered; the buttons are shown disabled so nothing shifts when it does. */
  checking: boolean;
  unavailable: boolean;
  reportUnavailable(): void;
};

/** Kept as an alias: the one chip look lives in `@/components/ui/button-styles`. */
export const BUTTON = CHIP;

export function useExerciseAudio(sampleText: string): ExerciseAudio {
  const { source } = useAudio();
  const [unavailable, setUnavailable] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    source.canPlay(sampleText).then(
      (ok) => { if (!cancelled) { setChecking(false); if (!ok) setUnavailable(true); } },
      () => { if (!cancelled) { setChecking(false); setUnavailable(true); } },
    );
    return () => {
      cancelled = true;
      source.stop();
    };
  }, [source, sampleText]);

  const reportUnavailable = useCallback(() => setUnavailable(true), []);
  return { checking, unavailable, reportUnavailable };
}

/**
 * `named` puts the sentence into each button's accessible name ("ฟัง She likes tea."), for lists of several sentences where
 * "ฟัง" ten times tells a screen-reader user nothing. The visible label stays the start of the name (label in name).
 */
export function PlayButtons({ audio, text, label = "ฟัง", named = false }: { audio: ExerciseAudio; text: string; label?: string; named?: boolean }) {
  const { source, accent, rate: normalRate } = useAudio();
  const abort = useRef<AbortController | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => () => abort.current?.abort(), []);
  if (audio.unavailable) return null;

  const play = (rate: number) => {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setFailed(false);
    source.play(text, { rate, accent, signal: ac.signal }).catch((e: unknown) => {
      if (e instanceof AudioUnavailableError) audio.reportUnavailable();
      else setFailed(true); // a one-off failure: keep the buttons
    });
  };

  return (
    <span className="inline-flex flex-col items-center gap-1">
      <span className="inline-flex flex-wrap justify-center gap-2">
        <button type="button" disabled={audio.checking} className={CHIP} aria-label={named ? `${label} ${text}` : undefined} onClick={() => play(normalRate)}><span aria-hidden="true" className={ICON_GLYPH}>{"\u25B6\uFE0E"}</span>{label}</button>
        <button type="button" disabled={audio.checking} className={CHIP} aria-label={named ? `${label}ช้า 0.75× ${text}` : undefined} onClick={() => play(0.75)}>{label}ช้า 0.75×</button>
      </span>
      {failed && <span role="status" className="text-sm text-bad-fg">เล่นเสียงไม่สำเร็จ ลองอีกครั้ง</span>}
    </span>
  );
}

/** For graded sound exercises, which are skipped (not scored) without sound. */
export const GRADED_NO_AUDIO_NOTE = "อุปกรณ์นี้ยังเล่นเสียงภาษาอังกฤษไม่ได้ ข้ามข้อนี้ไปก่อน";
export const NO_AUDIO_NOTE = "อุปกรณ์นี้ไม่มีเสียงภาษาอังกฤษ";

/**
 * Shown only when sound is not available: a Thai note and, when `onSkip` is given, "ข้าม". There is deliberately no
 * way to reveal a transcript: for the graded sound exercises that would give the answer away.
 */
export function AudioFallback({ audio, onSkip, note = NO_AUDIO_NOTE }: { audio: ExerciseAudio; onSkip?: () => void; note?: string }) {
  if (!audio.unavailable) return null;
  return (
    <div className="rounded-xl border border-hint/40 bg-hint-soft p-3.5 text-sm leading-relaxed text-hint-fg">
      <p>{note}</p>
      {onSkip && (
        <div className="mt-2">
          <button type="button" className={CHIP} onClick={onSkip}>ข้าม</button>
        </div>
      )}
    </div>
  );
}
