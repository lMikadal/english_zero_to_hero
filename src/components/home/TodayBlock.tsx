// Today's block on the home page, in its three states (design/ui-v3 mockups home-todo [design A], home-done, home-new).
// Server components: they show only what the page read. `lesson` is null when its file is missing or invalid; the day and
// the button still work, and nothing is invented in its place.
import Link from "next/link";
import type { ReactNode } from "react";
import type { Lesson } from "@/lib/content/schema";
import { COURSE_DAYS } from "@/lib/progress/config";
import { DayPath } from "./DayPath";
import { Block, BlockRows, ClockIcon, DoneMark, PRIMARY_BUTTON, SECONDARY_BUTTON, StepsIcon } from "./parts";

const LABEL = "บทเรียนวันนี้";

function DayHeading({ day }: { day: number }) {
  return (
    <h2 className="text-[30px] leading-[1.4] font-bold whitespace-nowrap">
      วันที่ {day} <span className="text-base font-normal text-muted">/ {COURSE_DAYS}</span>
    </h2>
  );
}

function Title({ lesson }: { lesson: Lesson }) {
  return (
    <div>
      <p lang="en" className="text-lg leading-normal font-semibold break-words">{lesson.title.en}</p>
      <p className="text-base leading-[1.6] text-muted">{lesson.title.th}</p>
    </div>
  );
}

/** The time and the level, as the mockup's two facts with icons (no middle dot). */
function Facts({ lesson }: { lesson: Lesson }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm leading-[1.6] text-muted">
      <li className="flex items-center gap-2">
        <ClockIcon />
        ประมาณ {lesson.estimatedMinutes} นาที
      </li>
      <li className="flex items-center gap-2">
        <StepsIcon />
        <span>
          เฟส {lesson.phase} ระดับ <span lang="en">{lesson.cefr === "preA1" ? "Pre-A1" : lesson.cefr}</span>
        </span>
      </li>
    </ul>
  );
}

function StartButton({ day, primary }: { day: number; primary: boolean }) {
  return (
    <Link href={`/day/${day}`} className={primary ? PRIMARY_BUTTON : SECONDARY_BUTTON}>
      เริ่มบทเรียนวันที่ {day}
    </Link>
  );
}

/** Today's lesson is still to do (and something was finished before: a new learner gets FirstLessonBlock). */
export function LessonToDoBlock({ day, lesson, rows }: { day: number; lesson: Lesson | null; rows: ReactNode[] }) {
  return (
    <Block label={LABEL}>
      <div className="flex items-start justify-between gap-3">
        <div className="shrink-0">
          <p className="text-sm leading-[1.6] text-muted">บทเรียนวันนี้</p>
          <DayHeading day={day} />
        </div>
        <DayPath focus={day} finishedThrough={day - 1} />
      </div>
      {lesson && <Title lesson={lesson} />}
      {lesson && <Facts lesson={lesson} />}
      <StartButton day={day} primary />
      <BlockRows>{rows}</BlockRows>
    </Block>
  );
}

/**
 * Today's lesson is done: see you tomorrow. The next lesson is still there as a secondary button (going on is allowed,
 * not urged). `finished` is the day finished today, `score` its score rounded down when it has one.
 */
export function LessonDoneBlock({
  finished,
  finishedLesson,
  score,
  nextDay,
  rows,
}: {
  finished: number;
  finishedLesson: Lesson | null;
  score: number | null;
  nextDay: number;
  rows: ReactNode[];
}) {
  return (
    <Block label={LABEL}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex shrink-0 flex-col gap-2">
          <DoneMark>วันนี้เรียนแล้ว</DoneMark>
          <h2 className="text-[22px] leading-[1.4] font-bold">เจอกันพรุ่งนี้</h2>
        </div>
        <DayPath focus={finished} finishedThrough={finished} />
      </div>
      <p className="text-base leading-[1.6] break-words text-muted">
        วันที่ {finished}
        {finishedLesson && (
          <>
            {" "}
            <span lang="en">{finishedLesson.title.en}</span>
          </>
        )}{" "}
        จบแล้ว{score !== null && ` ได้คะแนน ${score}%`} จะเรียนบทถัดไปต่อเลยก็ได้
      </p>
      <StartButton day={nextDay} primary={false} />
      <BlockRows>{rows}</BlockRows>
    </Block>
  );
}

/** Nothing finished yet: what the first lesson gives (its objectives), no zeros. */
export function FirstLessonBlock({ lesson, rows }: { lesson: Lesson | null; rows: ReactNode[] }) {
  return (
    <Block label={LABEL}>
      <div className="flex items-start justify-between gap-3">
        <div className="shrink-0">
          <p className="text-sm leading-[1.6] text-muted">บทเรียนแรกของคุณ</p>
          <DayHeading day={1} />
        </div>
        <DayPath focus={1} finishedThrough={0} />
      </div>
      {lesson && <Title lesson={lesson} />}
      {lesson && (
        <div className="flex flex-col gap-2">
          <p id="home-goals" className="text-sm leading-[1.6] text-muted">เรียนจบบทนี้แล้วจะ</p>
          <ul aria-labelledby="home-goals" className="flex flex-col gap-2">
            {lesson.objectives.map((o) => (
              <li key={o.th} className="flex items-start gap-3 text-base leading-[1.6]">
                <span aria-hidden="true" className="mt-2 size-2 shrink-0 rounded-full bg-accent" />
                <span>{o.th}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {lesson && <Facts lesson={lesson} />}
      <StartButton day={1} primary />
      <BlockRows>{rows}</BlockRows>
    </Block>
  );
}

/** Day 365 is done: no start button; the summary and the review stay as rows. */
export function CourseDoneBlock({ rows }: { rows: ReactNode[] }) {
  return (
    <Block label={LABEL}>
      <DoneMark>เรียนครบ {COURSE_DAYS} วันแล้ว ยินดีด้วย!</DoneMark>
      <BlockRows>{rows}</BlockRows>
    </Block>
  );
}
