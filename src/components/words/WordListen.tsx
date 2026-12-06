"use client";
// The listen buttons of the word detail page: the same speech audio and buttons as the cards (learner's accent).
import { AudioFallback, PlayButtons, useExerciseAudio } from "@/components/audio/AudioControls";

export function WordListen({ word }: { word: string }) {
  const audio = useExerciseAudio(word);
  return (
    <div className="flex flex-col items-center gap-2">
      <PlayButtons audio={audio} text={word} />
      <AudioFallback audio={audio} />
    </div>
  );
}
