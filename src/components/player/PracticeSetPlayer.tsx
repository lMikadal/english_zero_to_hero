"use client";
// Client boundary for the practice set page (เลือกฝึกเอง), like DayPlayer for a day: the sink is created here.
import { useState } from "react";
import type { VocabLookup } from "@/components/exercises/types";
import { getSyncSink } from "@/lib/offline/http-sink";
import { LessonPlayer, type PracticeSetPlay } from "./LessonPlayer";
import { UnsavedGuard } from "./UnsavedNote";

/**
 * Holds the set (and its words) it was opened with. The page builds the set from "today", so if it is rendered again after
 * midnight it would hand over tomorrow's set: the learner must keep the one being played and its end screen. For the same
 * reason the page is never refreshed from here (the menu pages are read again when they are opened).
 */
function HeldSet({ set, vocab, aiWriting, aiConversation }: { set: PracticeSetPlay; vocab: VocabLookup; aiWriting: boolean; aiConversation: boolean }) {
  // The one app-wide queue, created on first use in the browser.
  const [sink] = useState(getSyncSink);
  const [held] = useState({ set, vocab });
  return <LessonPlayer set={held.set} vocab={held.vocab} sink={sink} aiWriting={aiWriting} aiConversation={aiConversation} />;
}

export function PracticeSetPlayer({ set, vocab, aiWriting = false, aiConversation = false }: {
  set: PracticeSetPlay; vocab: VocabLookup; /** the server's flags (LessonPlayer) */ aiWriting?: boolean; aiConversation?: boolean;
}) {
  return (
    <>
      <UnsavedGuard />
      {/* "ฝึกอีกชุด" navigates to n+1: a new key mounts a new player (new session). The date is not part of the key. */}
      <HeldSet key={`${set.skill}-${set.n}`} set={set} vocab={vocab} aiWriting={aiWriting} aiConversation={aiConversation} />
    </>
  );
}
