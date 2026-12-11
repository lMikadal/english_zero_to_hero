"use client";
import { percentShown } from "@/components/checkpoint/view";
import Link from "next/link";
import { Card } from "@/components/exercises/ui/Card";
import { buttonClass } from "@/components/ui/button-styles";
import type { CompleteResult } from "@/lib/offline/sink";
import { POINTS_PER_LESSON } from "@/lib/rewards/config";
import { LessonSummary, type SummaryWord } from "./LessonSummary";
import { UnsavedNote } from "./UnsavedNote";

/** `error` = completeLesson threw or its promise rejected: nothing was decided, so trying again is safe. */
export type Completion = CompleteResult | { status: "error" };

/**
 * `result` is null while completeLesson is in flight. `localScore` (0..1, first attempts) is the fallback when the server did not give one.
 * `newWords` = the words this lesson taught (from the lesson file, so they are there offline too).
 */
export function CompletionScreen({
  day, result, localScore, onRetry, newWords = [],
}: { day: number; result: Completion | null; localScore: number | null; onRetry(): void; newWords?: readonly SummaryWord[] }) {
  const serverScore = result?.status === "done" ? result.response.progress.score : null;
  const score = serverScore ?? localScore;
  // A monthly checkpoint that now holds day+1 back is the way on (D10): the lesson is not offered until it is sat.
  const checkpoint = result?.status === "done" ? result.response.pendingCheckpoint : null;
  // The lesson summary is for the first completion of the day: the server's answer says so by carrying `summary`. Before the
  // answer (saving, queued offline, a failed save that can be retried) the words are shown already; an answer without a
  // summary (this day was finished before) or a refusal (nothing was saved) shows no block.
  const summary = result?.status === "done" ? result.response.summary ?? null : null;
  const showSummary = result?.status === "done" ? summary !== null : result?.status !== "rejected";
  const nextDay = result?.status === "done" && result.response.currentDay > day && checkpoint === null ? result.response.currentDay : null;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-16">
      <div className="flex flex-col gap-3">
        <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-full border border-good/40 bg-good-soft text-xl font-bold text-good-fg">✓</span>
        <h1 className="text-2xl font-bold leading-snug">จบบทเรียนแล้ว</h1>
      </div>
      {(score !== null || result?.status === "done") && (
        <Card pad="px-4 py-1" className="divide-y divide-line">
          {score !== null && <p className="py-3 text-lg font-bold">คะแนนบทเรียน {percentShown(score)}%</p>}
          {result?.status === "done" && (
            <p className="py-3 text-lg font-bold">สตรีค {result.response.streak.current} วัน (นานที่สุด {result.response.streak.longest} วัน)</p>
          )}
          {/* 5 points come from the progress row the FIRST completion of the day writes; the server marks that answer with
              `summary` (docs/PROGRESS.md section 8). A day finished before, or an answer not here yet, shows nothing. */}
          {summary !== null && <p className="py-3 text-lg leading-normal font-bold">+{POINTS_PER_LESSON} แต้ม</p>}
        </Card>
      )}
      {result === null && <p className="text-sm text-muted">กำลังบันทึก…</p>}
      {result?.status === "queued" && <p className="rounded-xl border border-hint/40 bg-hint-soft p-3.5 text-sm text-hint-fg">จะบันทึกเมื่อออนไลน์</p>}
      {result?.status === "rejected" && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad-soft p-3.5 text-sm text-bad-fg">
          {result.code === 409
            ? "บทเรียนนี้ยังถูกล็อกอยู่ จึงบันทึกผลไม่ได้ ให้เรียนบทก่อนหน้าให้จบก่อน"
            : "บันทึกไม่สำเร็จ กรุณาลองเรียนบทนี้ใหม่อีกครั้งภายหลัง"}
        </p>
      )}
      {result?.status === "error" && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl border border-bad/40 bg-bad-soft p-3.5 text-sm text-bad-fg">
          <p>บันทึกไม่สำเร็จ ลองอีกครั้งได้</p>
          <button type="button" onClick={onRetry} className={buttonClass("quiet")}>ลองอีกครั้ง</button>
        </div>
      )}
      {showSummary && <LessonSummary words={newWords} summary={summary} />}
      <UnsavedNote />
      <div className="mt-auto flex flex-col gap-2.5 pt-3">
        {checkpoint !== null && <Link href={`/checkpoint/${checkpoint}`} className={buttonClass("primary")}>ไปทำแบบทดสอบ</Link>}
        {nextDay !== null && <Link href={`/day/${nextDay}`} className={buttonClass("primary")}>ไปบทถัดไป</Link>}
        <Link href="/" className={buttonClass("secondary")}>กลับหน้าแรก</Link>
      </div>
    </main>
  );
}
