import Link from "next/link";
import type { ReactNode } from "react";
import { getDb } from "@/db/client";
import { getLearnerHome, type LearnerHome } from "@/db/queries/home";
import { getHomeExtras, type HomeExtras } from "@/db/queries/home-extras";
import { percentShown } from "@/components/checkpoint/view";
import { HomeCheckpointCard, HomeCheckpointLink } from "@/components/checkpoint/CheckpointEntry";
import { UnsavedNote } from "@/components/player/UnsavedNote";
import { WarmLesson } from "@/components/pwa/WarmLesson";
import { HomeReviewLink, type ReviewNumbers } from "@/components/review/ReviewEntry";
import { DbErrorScreen } from "@/components/ui/DbErrorScreen";
import { getCurrentUserId } from "@/lib/server/current-user";
import { getLesson } from "@/lib/content/repo";
import type { Lesson } from "@/lib/content/schema";
import { COURSE_DAYS } from "@/lib/progress/config";
import { cefrLabel } from "@/lib/progress/labels";
import { getWeakPointsSummary } from "@/lib/server/drill-session";
import { getReviewSummary } from "@/lib/srs/cards";

// Today's day and streak depend on the learner and the clock: never cache.
export const dynamic = "force-dynamic";

/** A quiet row under the lesson card: secondary to the lesson button on purpose (the look of HomeReviewLink). */
function HomeRow({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 text-[15px] font-medium text-fg">
      <span>{children}</span>
      <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m7.5 5 5 5-5 5" />
      </svg>
    </Link>
  );
}

export default async function Home() {
  let home: LearnerHome;
  let review: ReviewNumbers = null;
  let extras: HomeExtras | null = null;
  let weakToday = 0;
  try {
    const userId = await getCurrentUserId();
    home = await getLearnerHome(getDb(), userId);
    try {
      // The server's clock decides "today" (in the learner's zone, inside getReviewSummary); the same definition as /review.
      review = await getReviewSummary(getDb(), userId, new Date());
    } catch (e) {
      console.error("Cannot read the review summary:", e); // the tile and the link are left out, nothing is invented
    }
    // independent reads, side by side; each one fails alone and only leaves its own row or tile out
    [extras, weakToday] = await Promise.all([
      getHomeExtras(getDb(), userId, new Date()).catch((e: unknown) => {
        console.error("Cannot read the level and the latest score:", e);
        return null;
      }),
      // the same "แนะนำวันนี้" marks as the card on /practice and the list on /weak-points
      getWeakPointsSummary(getDb(), userId, new Date())
        .then((w) => w.points.filter((p) => p.recommended).length)
        .catch((e: unknown) => {
          console.error("Cannot read the weak points:", e);
          return 0;
        }),
    ]);
  } catch (e) {
    console.error("Cannot read the learner's home data:", e);
    return <DbErrorScreen retryHref="/" underNav />;
  }

  // The title comes from content/. A missing or invalid lesson file only hides the title; the start button still works.
  let lesson: Lesson | null = null;
  if (!home.courseComplete) {
    try {
      lesson = getLesson(home.currentDay);
    } catch (e) {
      console.error(`Cannot load lesson for day ${home.currentDay}:`, e);
    }
  }
  const finished = home.courseComplete ? COURSE_DAYS : home.currentDay - 1;
  const tiles = [
    { label: "สตรีคต่อเนื่อง", value: `${home.streak.current} วัน` },
    { label: "สตรีคนานที่สุด", value: `${home.streak.longest} วัน` },
    ...(review ? [{ label: "คำที่เรียนแล้ว", value: String(review.withCard) }] : []),
    // rounded down, like the lesson's own completion screen
    ...(extras?.latestScore ? [{ label: "คะแนนบทล่าสุด", value: `${percentShown(extras.latestScore.score)}%` }] : []),
  ];

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-4 pt-14">
      <header className="flex flex-col gap-1.5">
        <h1 lang="en" className="text-2xl font-bold tracking-tight">English Zero to Hero</h1>
        <p className="text-sm text-muted">ฝึกภาษาอังกฤษทุกวัน จากศูนย์สู่มือโปร</p>
      </header>
      {home.courseComplete ? (
        <p className="rounded-2xl border border-good bg-good-soft p-4 text-lg font-semibold text-good-fg">
          เรียนครบ {COURSE_DAYS} วันแล้ว ยินดีด้วย!
        </p>
      ) : home.blockingCheckpoint !== null ? (
        // a monthly checkpoint holds day A+1 back (any score unlocks it): it is today's one primary action
        <HomeCheckpointCard afterDay={home.blockingCheckpoint} />
      ) : (
        <section aria-label="บทเรียนวันนี้" className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-muted">บทเรียนวันนี้</p>
              <h2 className="text-3xl font-bold">
                วันที่ {home.currentDay} <span className="text-base font-normal text-muted">/ {COURSE_DAYS}</span>
              </h2>
            </div>
            {lesson && (
              <span className="shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-medium text-fg">
                เฟส {lesson.phase} · <span lang="en">{lesson.cefr === "preA1" ? "Pre-A1" : lesson.cefr}</span>
              </span>
            )}
          </div>
          {lesson && (
            <div>
              <p lang="en" className="text-base font-semibold">{lesson.title.en}</p>
              <p className="text-base text-muted">{lesson.title.th}</p>
            </div>
          )}
          <div
            role="progressbar"
            aria-label="เรียนแล้ว"
            aria-valuemin={0}
            aria-valuemax={COURSE_DAYS}
            aria-valuenow={finished}
            aria-valuetext={`${finished} จาก ${COURSE_DAYS} วัน`}
            className="h-1.5 w-full overflow-hidden rounded-full bg-surface"
          >
            <div className="h-full min-w-1.5 rounded-full bg-accent" style={{ width: `${(finished / COURSE_DAYS) * 100}%` }} />
          </div>
          <Link
            href={`/day/${home.currentDay}`}
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-lg font-semibold text-on-accent"
          >
            เริ่มบทเรียนวันที่ {home.currentDay}
          </Link>
        </section>
      )}
      {home.courseComplete && <HomeRow href="/progress/summary">ดูสรุปผลการเรียน</HomeRow>}
      {home.blockingCheckpoint === null && <HomeCheckpointLink note={home.checkpointNote} />}
      <HomeReviewLink summary={review} />
      {weakToday > 0 && <HomeRow href="/weak-points">{`ควรฝึกเพิ่ม · แนะนำวันนี้ ${weakToday} จุด`}</HomeRow>}
      {/* three tiles fit one row at 360px; four go two by two */}
      <dl className={`grid gap-3 ${tiles.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {tiles.map((s) => (
          <div key={s.label} className="flex flex-col-reverse gap-1 rounded-2xl border border-line bg-card p-3">
            <dt className="text-xs text-muted">{s.label}</dt>
            <dd className="m-0 text-lg font-bold">{s.value}</dd>
          </div>
        ))}
      </dl>
      {extras && (
        <HomeRow href="/progress">
          ระดับโดยประมาณ <span lang="en" className="font-bold">{cefrLabel(extras.level)}</span>
        </HomeRow>
      )}
      {home.activeToday && (
        <p className="flex items-center gap-2 rounded-xl border border-good bg-good-soft px-3.5 py-3 text-sm font-medium text-good-fg">
          <span aria-hidden="true">✓</span>
          {/* the card above says the next lesson is locked: keep the reward, point it at the checkpoint */}
          {home.blockingCheckpoint !== null ? "วันนี้เรียนแล้ว ทำแบบทดสอบประจำเดือนต่อได้เลย" : "วันนี้เรียนแล้ว เรียนบทถัดไปต่อได้เลย"}
        </p>
      )}
      {/* today's lesson is stored on the device now, so it opens even if the connection is gone when it is tapped */}
      {!home.courseComplete && home.blockingCheckpoint === null && <WarmLesson day={home.currentDay} />}
      <UnsavedNote />
    </main>
  );
}
