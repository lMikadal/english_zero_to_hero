"use client";
import { percentShown } from "@/components/checkpoint/view";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button-styles";
import { PRACTICE_SET_MAX_N, type CompletePracticeResponse, type ReplaySkill } from "@/lib/attempts/contract";
import type { CompleteResult } from "@/lib/offline/sink";
import { replayHref } from "@/lib/practice/replay";
import { practiceSetHref } from "@/lib/practice/set";
import { DoneTick, FinishHead, NOTE_BAD, NOTE_HINT, ScoreRing, StreakLine } from "./finish";
import { UnsavedNote } from "./UnsavedNote";

/** `error` = completePractice threw or its promise rejected: nothing was decided, so trying again is safe. */
export type PracticeCompletion = CompleteResult<CompletePracticeResponse> | { status: "error" };

/**
 * End of a replay (docs/plans/replay-plan.md 3.6). `result` is null while completePractice is in flight; `localScore`
 * (0..1, first attempts) is the fallback until the server answers. No "next lesson": a replay never moves the learner on.
 * `selfRated`: the learner self-rated an answer in this session (known locally; the server only reports scored ones).
 * `onReplay` lets the player start a fresh session in place (the link alone would not remount it).
 * `set` instead of `day`/`skill`: the end of a practice set (docs/plans/replay-plan.md 9). It counts for the streak like a whole
 * lesson, has no lesson score, and offers the next set of the skill ("ฝึกอีกชุด") instead of "เล่นอีกครั้ง".
 */
export function PracticeCompletionScreen(
  props: ({ day: number; skill: ReplaySkill | null; set?: undefined } | { set: { skill: ReplaySkill; n: number }; day?: undefined; skill?: undefined }) & {
    result: PracticeCompletion | null; localScore: number | null; selfRated?: boolean; onRetry(): void; onReplay?(): void;
  },
) {
  const { set, result, localScore, selfRated = false, onRetry, onReplay } = props;
  const replay = props.set === undefined ? { day: props.day, skill: props.skill } : null;
  // a set is scored and counted like a whole lesson (null): one skill's section of one day is what does not count
  const skill = replay ? replay.skill : null;
  const done = result?.status === "done" ? result.response : null;
  const score = done ? done.session.score : localScore;
  // Whole lesson, nothing scored and the server did not count it: no answer was stored at all (a self-rated answer would have counted).
  const noAnswers = skill === null && done !== null && done.session.score === null && !done.countedForStreak;
  const lessonLine = done && done.lessonScore !== null ? `คะแนนเดิมของบท ${percentShown(done.lessonScore)}% (ไม่เปลี่ยน)` : null;
  const bare = skill === null && done !== null && !done.countedForStreak && !noAnswers;
  // ui-v3 variant B (design/ui-v3/mockups/practice-done.html): the score is the ring at the top; no score, the quiet ✓
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-10">
      <FinishHead ring={score !== null ? <ScoreRing percent={percentShown(score)} label="คะแนนรอบนี้" /> : <DoneTick />} title={set ? "จบชุดฝึกแล้ว" : "จบการเล่นซ้ำแล้ว"}>
        {score === null && skill !== null && (
          <p className="text-base leading-normal font-bold">{selfRated ? "ส่วนนี้ประเมินตัวเอง ไม่มีคะแนน" : "ส่วนนี้ไม่มีข้อที่ให้คะแนน"}</p>
        )}
        {score === null && skill === null && (noAnswers
          ? <p className="text-base leading-normal font-bold">ไม่มีคำตอบที่บันทึกในรอบนี้ จึงไม่นับสตรีค</p>
          : <p className="text-base leading-normal font-bold">รอบนี้ไม่มีข้อที่ให้คะแนน</p>)}
        {skill === null && done && done.countedForStreak && <StreakLine current={done.streak.current} longest={done.streak.longest} />}
      </FinishHead>
      {(lessonLine !== null || skill !== null || bare) && (
        <div className="flex flex-col items-center gap-1 text-center">
          {lessonLine !== null && <p className="text-base leading-normal text-muted">{lessonLine}</p>}
          {skill !== null && <p className="text-sm leading-[1.6] text-muted">ฝึกแยกส่วนไม่นับสตรีค นับเมื่อเล่นทั้งบทจนจบ</p>}
          {bare && <p className="text-sm leading-[1.6] text-muted">รอบนี้ไม่ได้นับเพิ่มในสตรีค</p>}
        </div>
      )}
      {result === null && <p className="text-center text-sm leading-[1.6] text-muted">กำลังบันทึก…</p>}
      {result?.status === "queued" && <p className={NOTE_HINT}>จะบันทึกเมื่อออนไลน์</p>}
      {result?.status === "rejected" && (
        <p role="alert" className={NOTE_BAD}>
          {result.code === 409 && set
            ? "ชุดนี้บันทึกไม่ได้ ข้อในชุดไม่ตรงกับบทที่เรียนจบแล้ว"
            : result.code === 409
            ? "บทนี้ยังเล่นซ้ำไม่ได้ (ยังเรียนไม่จบ หรือไม่มีส่วนนี้)"
            : "บันทึกไม่สำเร็จ กรุณาลองเล่นซ้ำอีกครั้งภายหลัง"}
        </p>
      )}
      {result?.status === "error" && (
        <div role="alert" className={`flex flex-col gap-3 ${NOTE_BAD}`}>
          <p>บันทึกไม่สำเร็จ ลองอีกครั้งได้</p>
          <button type="button" onClick={onRetry} className={buttonClass("quiet")}>ลองอีกครั้ง</button>
        </div>
      )}
      <UnsavedNote />
      {!replay ? (
        <div className="mt-auto flex flex-col gap-3 pt-3">
          {set && set.n < PRACTICE_SET_MAX_N && <Link href={practiceSetHref(set.skill, set.n + 1)} className={buttonClass("primary")}>ฝึกอีกชุด</Link>}
          <Link href="/practice" className={buttonClass("secondary")}>กลับไปหน้าฝึกเพิ่ม</Link>
        </div>
      ) : (
        <div className="mt-auto flex flex-col gap-3 pt-3">
          <Link
            href={replayHref(replay.day, replay.skill)}
            onClick={onReplay ? (e) => { e.preventDefault(); onReplay(); } : undefined}
            className={buttonClass("primary")}
          >
            เล่นอีกครั้ง
          </Link>
          <Link href="/practice" className={buttonClass("secondary")}>กลับไปหน้าฝึกเพิ่ม</Link>
          <Link href="/" className={buttonClass("secondary")}>กลับหน้าแรก</Link>
        </div>
      )}
    </main>
  );
}
