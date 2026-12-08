"use client";
// Client boundary for the practice set page (เลือกฝึกเอง), like DayPlayer for a day: the sink is created here.
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import type { VocabLookup } from "@/components/exercises/types";
import { getSyncSink } from "@/lib/offline/http-sink";
import { LessonPlayer, type PracticeSetPlay } from "./LessonPlayer";
import { UnsavedGuard } from "./UnsavedNote";

export function PracticeSetPlayer({ set, vocab }: { set: PracticeSetPlay; vocab: VocabLookup }) {
  // The one app-wide queue, created on first use in the browser.
  const [sink] = useState(getSyncSink);
  const router = useRouter();
  // The streak may have changed: pages the browser may serve from its cache (home) are stale now.
  const refresh = useCallback(() => router.refresh(), [router]);
  return (
    <>
      <UnsavedGuard />
      {/* "ฝึกอีกชุด" navigates to n+1: a new key mounts a new player (new session) */}
      <LessonPlayer key={`${set.skill}-${set.date}-${set.n}`} set={set} vocab={vocab} sink={sink} onDone={refresh} />
    </>
  );
}
