import type { ReactNode } from "react";
import { getDb } from "@/db/client";
import { getLearnerHome, type LearnerHome } from "@/db/queries/home";
import { getHomeExtras, type HomeExtras } from "@/db/queries/home-extras";
import { getRewards } from "@/db/queries/rewards";
import { percentShown } from "@/components/checkpoint/view";
import { HomeCheckpointCard, HomeCheckpointLink } from "@/components/checkpoint/CheckpointEntry";
import { NumbersStrip, type StripCell } from "@/components/home/NumbersStrip";
import { BlockRow, CalendarIcon, DoneMark, QuietLink, SummaryIcon } from "@/components/home/parts";
import { CourseDoneBlock, FirstLessonBlock, LessonDoneBlock, LessonToDoBlock } from "@/components/home/TodayBlock";
import { UnsavedNote } from "@/components/player/UnsavedNote";
import { CheckInButton } from "@/components/rewards/CheckInButton";
import { WarmLesson } from "@/components/pwa/WarmLesson";
import { HomeReviewLink, type ReviewNumbers } from "@/components/review/ReviewEntry";
import { getCurrentUserId } from "@/lib/server/current-user";
import { getJigsawCollection, getLesson } from "@/lib/content/repo";
import type { Lesson } from "@/lib/content/schema";
import { COURSE_DAYS } from "@/lib/progress/config";
import { cefrLabel } from "@/lib/progress/labels";
import { PIECES_PER_PICTURE } from "@/lib/rewards/config";
import type { RewardsState } from "@/lib/rewards/contract";
import type { PictureMeta } from "@/lib/rewards/pictures";
import { getWeakPointsSummary } from "@/lib/server/drill-session";
import { getReviewSummary } from "@/lib/srs/cards";
import { loadErrorScreen, rethrowIfSignedOut } from "@/lib/server/page-errors";

// Today's day and streak depend on the learner and the clock: never cache.
export const dynamic = "force-dynamic";

/** The lesson file of a day, or null: a missing or invalid file only hides the title, the time and the goals. */
function lessonOf(day: number): Lesson | null {
  try {
    return getLesson(day);
  } catch (e) {
    rethrowIfSignedOut(e);
    console.error(`Cannot load lesson for day ${day}:`, e);
    return null;
  }
}

/** The pictures' numbers and days, or none when the collection is broken (then only the jigsaw count is left out). */
function pictureMetas(): { metas: readonly PictureMeta[]; ok: boolean } {
  try {
    return { metas: getJigsawCollection().map(({ n, fromDay }) => ({ n, fromDay })), ok: true };
  } catch (e) {
    rethrowIfSignedOut(e);
    console.error("Cannot load the jigsaw pictures:", e);
    return { metas: [], ok: false };
  }
}

/** "แต้ม 6 · เลเวล 2 · จิ๊กซอว์ 1/9": each number stays with its label (360px). The count only when a picture is current. */
function RewardsRow({ rewards, withCount }: { rewards: RewardsState; withCount: boolean }) {
  const count = withCount && rewards.picture.status === "open" ? `${rewards.piecesOpen.length}/${PIECES_PER_PICTURE}` : "";
  return (
    <>
      <span className="whitespace-nowrap">แต้ม <b className="font-semibold text-fg">{rewards.balance}</b></span>
      {" · "}
      <span className="whitespace-nowrap">เลเวล <b className="font-semibold text-fg">{rewards.level}</b></span>
      {" · "}
      <span className="whitespace-nowrap">
        จิ๊กซอว์{count && <> <b className="font-semibold text-fg">{count}</b></>}
      </span>
    </>
  );
}

// The home page as ui-v3 design A (design/ui-v3/mockups/home-todo.html, home-done.html, home-new.html).
export default async function Home() {
  let home: LearnerHome;
  let review: ReviewNumbers = null;
  let extras: HomeExtras | null = null;
  let weakToday = 0;
  let rewards: RewardsState | null = null;
  const pictures = pictureMetas();
  try {
    const userId = await getCurrentUserId();
    home = await getLearnerHome(getDb(), userId);
    try {
      // The server's clock decides "today" (in the learner's zone, inside getReviewSummary); the same definition as /review.
      review = await getReviewSummary(getDb(), userId, new Date());
    } catch (e) {
      rethrowIfSignedOut(e);
      console.error("Cannot read the review summary:", e); // the cell and the row are left out, nothing is invented
    }
    // independent reads, side by side; each one fails alone and only leaves its own row or cell out
    [extras, weakToday, rewards] = await Promise.all([
      getHomeExtras(getDb(), userId, new Date()).catch((e: unknown) => {
        rethrowIfSignedOut(e);
        console.error("Cannot read the level and the latest score:", e);
        return null;
      }),
      // the same "แนะนำวันนี้" marks as the card on /practice and the list on /weak-points
      getWeakPointsSummary(getDb(), userId, new Date())
        .then((w) => w.points.filter((p) => p.recommended).length)
        .catch((e: unknown) => {
          rethrowIfSignedOut(e);
          console.error("Cannot read the weak points:", e);
          return 0;
        }),
      // points, level, today's check-in and the current picture (docs/PROGRESS.md section 8)
      getRewards(getDb(), userId, new Date(), pictures.metas).catch((e: unknown) => {
        rethrowIfSignedOut(e);
        console.error("Cannot read the rewards:", e);
        return null;
      }),
    ]);
  } catch (e) {
    return loadErrorScreen(e, "/", { underNav: true, log: "Cannot read the learner's home data:" });
  }

  const blocked = !home.courseComplete && home.blockingCheckpoint !== null;
  const lessonOffered = !home.courseComplete && !blocked;
  const isNew = lessonOffered && home.currentDay === 1;
  // today's LESSON is done (a review alone also makes today active): from the extras, so a failed read means "to do"
  const finishedToday = lessonOffered && !isNew ? (extras?.finishedToday ?? null) : null;
  const finished = home.courseComplete ? COURSE_DAYS : home.currentDay - 1;

  // the rows at the foot of today's block
  const rows = [
    home.courseComplete && (
      <BlockRow key="summary" href="/progress/summary" icon={<SummaryIcon />}>
        ดูสรุปผลการเรียน
      </BlockRow>
    ),
    // a row only when something is due (HomeReviewLink renders nothing otherwise; the block must not draw an empty line)
    review !== null && review.due > 0 && <HomeReviewLink key="review" summary={review} />,
  ];

  // quiet rows with no box: the mockup's level row, and the rows the mockup has no place for
  const links = [
    extras && (
      <QuietLink key="level" href="/progress">
        ระดับโดยประมาณ <b lang="en" className="font-semibold text-fg">{cefrLabel(extras.level)}</b>
      </QuietLink>
    ),
    weakToday > 0 && (
      <QuietLink key="weak" href="/weak-points">
        ควรฝึกเพิ่ม <b className="font-semibold text-fg">แนะนำวันนี้ {weakToday} จุด</b>
      </QuietLink>
    ),
    !blocked && <HomeCheckpointLink key="checkpoint" note={home.checkpointNote} />,
  ];

  const cells: StripCell[] = [
    { label: "สตรีค", value: `${home.streak.current} วัน` },
    ...(review ? [{ label: "คำที่เรียนแล้ว", value: `${review.withCard} คำ` }] : []),
    // rounded down, like the lesson's own completion screen
    ...(extras?.latestScore ? [{ label: "คะแนนบทล่าสุด", value: `${percentShown(extras.latestScore.score)}%` }] : []),
  ];

  let block: ReactNode;
  if (home.courseComplete) block = <CourseDoneBlock rows={rows} />;
  else if (blocked) block = <HomeCheckpointCard afterDay={home.blockingCheckpoint!} rows={rows} />;
  else if (isNew) block = <FirstLessonBlock lesson={lessonOf(1)} rows={rows} />;
  else if (finishedToday !== null) {
    const score = extras?.latestScore?.day === finishedToday ? percentShown(extras.latestScore.score) : null;
    block = <LessonDoneBlock finished={finishedToday} finishedLesson={lessonOf(finishedToday)} score={score} nextDay={home.currentDay} rows={rows} />;
  } else block = <LessonToDoBlock day={home.currentDay} lesson={lessonOf(home.currentDay)} rows={rows} />;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-5 pt-14">
      <header className="flex flex-col gap-1">
        <h1 lang="en" className="text-[22px] leading-[1.4] font-bold">English Zero to Hero</h1>
        <p className="text-sm leading-[1.6] text-muted">ฝึกภาษาอังกฤษทุกวัน จากศูนย์สู่มือโปร</p>
      </header>
      {block}
      {/* the block above says the next lesson is locked: keep the reward, point it at the checkpoint */}
      {blocked && home.activeToday && <DoneMark>วันนี้เรียนแล้ว ทำแบบทดสอบประจำเดือนต่อได้เลย</DoneMark>}
      {/* today's check-in and the one row of points, level and jigsaw, right under the block */}
      {rewards && (
        <div className="-mt-2 flex flex-col">
          <CheckInButton checkedInToday={rewards.checkedInToday} />
          <QuietLink href="/rewards">
            <RewardsRow rewards={rewards} withCount={pictures.ok} />
          </QuietLink>
        </div>
      )}
      {isNew ? (
        <>
          <p className="flex items-center gap-3 px-1 text-sm leading-[1.6] text-muted">
            <CalendarIcon />
            <span>เรียนจบบทแรกวันนี้ สตรีคจะเริ่มนับเป็นวันที่ 1</span>
          </p>
          <div className="flex flex-col px-1">{links}</div>
        </>
      ) : (
        <NumbersStrip finished={finished} cells={cells} longestStreak={home.streak.longest} links={links} />
      )}
      {/* today's lesson is stored on the device now, so it opens even if the connection is gone when it is tapped */}
      {lessonOffered && <WarmLesson day={home.currentDay} />}
      <UnsavedNote />
    </main>
  );
}
