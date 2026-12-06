"use client";
// The listen buttons of the word detail page: the same speech audio and buttons as the cards (learner's accent), and under them
// the "อัดเสียงของฉัน" block (Record & Compare) so the learner can alternate the word and their own try.
import { AudioFallback, PlayButtons, useExerciseAudio } from "@/components/audio/AudioControls";
import { RecordCompare } from "@/components/recording/RecordCompare";
import { PlaybackScope } from "@/lib/recording/playback-scope";

export function WordListen({ word }: { word: string }) {
  const audio = useExerciseAudio(word);
  return (
    <PlaybackScope>
      <div className="flex w-full flex-col items-center gap-2">
        <PlayButtons audio={audio} text={word} />
        <AudioFallback audio={audio} />
        <div className="w-full text-left">
          <RecordCompare resetKey={word} compare={!audio.unavailable} />
        </div>
      </div>
    </PlaybackScope>
  );
}
