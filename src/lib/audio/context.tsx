"use client";
// Client-safe. Exercise components read audio from here so tests can wrap them with a fake provider.
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { createSilentAudioSource, type Accent, type AudioSource } from "./source";

/** `rate`: the speed of the "ฟัง" button on this device (src/lib/audio/speed.ts); "ฟังช้า" is always 0.75. */
export type AudioValue = { source: AudioSource; accent: Accent; rate: number };

export const AudioContext = createContext<AudioValue>({ source: createSilentAudioSource(), accent: "us", rate: 1 });

export function AudioProvider({ source, accent = "us", rate = 1, children }: { source: AudioSource; accent?: Accent; rate?: number; children: ReactNode }) {
  const value = useMemo(() => ({ source, accent, rate }), [source, accent, rate]);
  return <AudioContext.Provider value={value}>{children}</AudioContext.Provider>;
}

export function useAudio(): AudioValue {
  return useContext(AudioContext);
}
