"use client";
// Never two sounds at once on a screen with Record & Compare. Wrap the screen (the exercise, the word card) in <PlaybackScope>:
// every original played inside it (PlayButtons and anything else that plays through useAudio()) first tells the scope's
// listeners, so the record block stops recording and stops the learner's own recording. The other direction needs no scope:
// the block calls `useAudio().source.stop()` before it records or plays the learner's voice.
// The record block renders nothing outside a scope, so a screen cannot get the block without the coordination.
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { AudioProvider, useAudio } from "@/lib/audio/context";
import type { AudioSource } from "@/lib/audio/source";

export type PlaybackScopeValue = {
  /** Called synchronously before an original starts (still inside the tap). Returns the unsubscribe function. */
  onOriginalPlay(listener: () => void): () => void;
};

const ScopeContext = createContext<PlaybackScopeValue | null>(null);

export function PlaybackScope({ children }: { children: ReactNode }) {
  const { source, accent, rate } = useAudio();
  const [listeners] = useState(() => new Set<() => void>());
  const wrapped = useMemo<AudioSource>(
    () => ({
      kind: source.kind,
      canPlay: (text) => source.canPlay(text),
      // not async: speech must start synchronously inside the tap (see speech-source.ts)
      play: (text, opts) => {
        for (const listener of listeners) listener();
        return opts === undefined ? source.play(text) : source.play(text, opts);
      },
      stop: () => source.stop(),
    }),
    [source, listeners],
  );
  const scope = useMemo<PlaybackScopeValue>(
    () => ({
      onOriginalPlay(listener) {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    }),
    [listeners],
  );
  return (
    <ScopeContext.Provider value={scope}>
      <AudioProvider source={wrapped} accent={accent} rate={rate}>{children}</AudioProvider>
    </ScopeContext.Provider>
  );
}

export function usePlaybackScope(): PlaybackScopeValue | null {
  return useContext(ScopeContext);
}
