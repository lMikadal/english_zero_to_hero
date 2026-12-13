import Link from "next/link";
import type { ReactNode } from "react";
import { percentShown } from "@/components/checkpoint/view";
import { thaiDate } from "@/components/player/LessonSummary";
import { buttonClass } from "@/components/ui/button-styles";
import { DbErrorScreen } from "@/components/ui/DbErrorScreen";
import { getDb } from "@/db/client";
import { getCourseSummary, type CourseSummary } from "@/db/queries/course-summary";
import { cefrLabel } from "@/lib/progress/labels";
import { getCurrentUserId } from "@/lib/server/current-user";

// Every number depends on the learner and the clock: never cache.
export const dynamic = "force-dynamic";

const count = (n: number) => n.toLocaleString("en-US");

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-1 rounded-[20px] border border-line bg-card p-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="m-0 text-lg font-bold">{children}</dd>
    </div>
  );
}

/** /progress/summary (no main menu, like /weak-points: the way back is the link at the bottom): the whole course in a few numbers; after day 365 it is the end-of-course summary. */
export default async function CourseSummaryPage() {
  let s: CourseSummary;
  try {
    s = await getCourseSummary(getDb(), await getCurrentUserId(), new Date());
  } catch (e) {
    console.error("Cannot read the course summary:", e);
    return <DbErrorScreen retryHref="/progress/summary" />;
  }
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-14">
      <h1 className="text-2xl leading-[1.4] font-bold tracking-tight">สรุปผลการเรียน</h1>
      {s.courseComplete ? (
        <p className="rounded-[20px] border border-good bg-good-soft p-4 text-lg font-semibold text-good-fg">เรียนครบ {s.totalLessons} วันแล้ว ยินดีด้วย!</p>
      ) : (
        <p className="text-sm text-muted">สรุปถึงวันนี้ เมื่อเรียนครบ {s.totalLessons} วัน หน้านี้จะเป็นสรุปของทั้งหลักสูตร</p>
      )}
      <dl className="grid grid-cols-2 gap-3">
        <Tile label="บทเรียนที่จบ">{s.lessonsDone} / {s.totalLessons} บท</Tile>
        <Tile label="วันที่เรียน">{count(s.activeDays)} วัน</Tile>
        <Tile label="สตรีคนานที่สุด">{count(s.longestStreak)} วัน</Tile>
        <Tile label="คะแนนบทเรียนเฉลี่ย">{s.averageScore === null ? "ยังไม่มี" : `${percentShown(s.averageScore)}%`}</Tile>
        <Tile label="คำที่เรียนแล้ว">{count(s.words.learned)} คำ</Tile>
        <Tile label="คำที่รู้จริง">{count(s.words.known)} คำ</Tile>
        <Tile label="แบบทดสอบประจำเดือนที่ผ่าน">{s.checkpoints.passed} / {s.checkpoints.total} ครั้ง</Tile>
        <Tile label="ระดับโดยประมาณ"><span lang="en">{cefrLabel(s.level)}</span></Tile>
        <Tile label="เริ่มเรียน">{thaiDate(s.startDate)}</Tile>
        {s.finishedOn ? <Tile label="เรียนจบ">{thaiDate(s.finishedOn)}</Tile> : null}
      </dl>
      <p className="text-sm text-muted">วันที่เรียน = วันที่นับสตรีค · รู้จริง = นึกออกทั้งสองทิศและระบบคาดว่าจำได้เกิน 3 สัปดาห์ · ระดับประมาณจากผลในแอป ไม่ใช่ผลสอบมาตรฐาน</p>
      <Link href="/progress" className={buttonClass("secondary")}>กลับไปหน้าพัฒนาการ</Link>
    </main>
  );
}
