"use client";
// Client boundary for /bonus: the shared offline queue, the real clock and the id generator are created here.
import { useState } from "react";
import { UnsavedGuard } from "@/components/player/UnsavedNote";
import { newId } from "@/lib/attempts/contract";
import type { BonusLevel } from "@/lib/bonus/config";
import type { BonusLearnWord } from "@/lib/bonus/contract";
import { getSyncSink } from "@/lib/offline/http-sink";
import { BonusLearn } from "./BonusLearn";
import { usePendingBonus } from "./BonusLearnLink";

// The one place this page reads the browser's clock.
const clock = () => new Date();

export function BonusLearnApp({ level, words }: { level: BonusLevel | null; words: BonusLearnWord[] }) {
  const [sink] = useState(getSyncSink);
  const pendingSave = usePendingBonus(sink);
  return (
    <>
      <UnsavedGuard />
      <BonusLearn level={level} words={words} sink={sink} now={clock} newId={newId} pendingSave={pendingSave} />
    </>
  );
}
