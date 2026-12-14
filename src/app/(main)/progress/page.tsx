import Link from "next/link";
import { useId, type ReactNode } from "react";
import { buttonClass } from "@/components/ui/button-styles";
import { checkpointNumber, percentShown } from "@/components/checkpoint/view";
import { thaiDate } from "@/components/player/LessonSummary";
import { ProgressHistory } from "@/components/progress/ProgressHistory";
import { getDb } from "@/db/client";
import { getProgressPage, type ProgressPageData } from "@/db/queries/progress-page";
import { getRewards } from "@/db/queries/rewards";
import { CHECKPOINT_PASS_SCORE } from "@/lib/progress/config";
import { cefrLabel } from "@/lib/progress/labels";
import { OUTSIDE_OXFORD } from "@/lib/progress/vocab";
import type { RewardsState } from "@/lib/rewards/contract";
import { getCurrentUserId } from "@/lib/server/current-user";
import { loadErrorScreen, rethrowIfSignedOut } from "@/lib/server/page-errors";

// Every number depends on the learner and the clock: never cache.
export const dynamic = "force-dynamic";

const count = (n: number) => n.toLocaleString("en-US");

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-base font-semibold">{title}</h2>
        {aside ? <span className="shrink-0 text-sm text-muted">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** A label and its value on one line (the value next to its <dt>, so a test can read it as the label's sibling). */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[15px] text-muted">{label}</dt>
      <dd className="m-0 text-right text-[15px] font-semibold">{children}</dd>
    </div>
  );
}

function LevelCard({ cefr }: { cefr: ProgressPageData["cefr"] }) {
  const next = cefr.next;
  const percent = cefr.percentToNext ?? 0;
  return (
    <section aria-labelledby="progress-level" className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-5">
      <h2 id="progress-level" className="text-sm font-medium text-muted">ระดับโดยประมาณ</h2>
      <div className="flex items-end justify-between gap-3">
        <p lang="en" className="text-4xl font-bold tracking-tight">{cefrLabel(cefr.level)}</p>
        {next ? <p className="shrink-0 text-sm text-muted">ไป <span lang="en">{next.level}</span> แล้ว {percent}%</p> : null}
      </div>
      {next ? (
        <>
          <div
            role="progressbar"
            aria-label={`ความคืบหน้าไประดับ ${next.level}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-1.5 w-full overflow-hidden rounded-full bg-surface"
          >
            {percent > 0 ? <div className="h-full min-w-1.5 rounded-full bg-accent" style={{ width: `${percent}%` }} /> : null}
          </div>
          <p className="text-sm text-muted">
            <span lang="en">{next.level}</span> ต้องผ่านแบบทดสอบครั้งที่ {checkpointNumber(next.checkpointDay)} (หลังวันที่ {next.checkpointDay}) ได้ {Math.round(CHECKPOINT_PASS_SCORE * 100)}% ขึ้นไป และรู้จริง {count(next.minKnownWords)} คำ
          </p>
        </>
      ) : (
        <p className="text-sm text-muted">ระดับสูงสุดของหลักสูตรนี้</p>
      )}
      <p className="text-sm text-muted">ประมาณจากผลในแอป ไม่ใช่ผลสอบมาตรฐาน</p>
    </section>
  );
}

/** The points level (docs/PROGRESS.md section 8), not the CEFR estimate above it. A ui-v3 block. */
function PointsLevelCard({ rewards }: { rewards: Pick<RewardsState, "lifetime" | "progress"> }) {
  const { level, levelStart, nextLevelAt, intoLevel, toNext } = rewards.progress;
  return (
    <section aria-labelledby="progress-points-level" className="flex flex-col gap-3 rounded-[20px] bg-card p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="progress-points-level" className="text-lg leading-normal font-semibold whitespace-nowrap">เลเวล {level}</h2>
        <p className="text-right text-sm leading-[1.6] text-muted">อีก {toNext} แต้มถึงเลเวล {level + 1}</p>
      </div>
      <div
        role="progressbar"
        aria-label={`ไปเลเวล ${level + 1}`}
        aria-valuemin={0}
        aria-valuemax={nextLevelAt - levelStart}
        aria-valuenow={intoLevel}
        className="h-2 w-full overflow-hidden rounded-full bg-surface"
      >
        {intoLevel > 0 ? <div className="h-full min-w-1.5 rounded-full bg-accent" style={{ width: `${(intoLevel / (nextLevelAt - levelStart)) * 100}%` }} /> : null}
      </div>
      <p className="text-sm leading-[1.6] text-muted">แต้มสะสมทั้งหมด {count(rewards.lifetime)} แต้ม (จากบทเรียนและการเช็คอิน)</p>
      <Link href="/rewards" className="inline-flex min-h-11 min-w-11 items-center self-start text-base leading-normal font-medium text-accent underline underline-offset-4">ดูแต้มและจิ๊กซอว์</Link>
    </section>
  );
}

function planStatus(plan: NonNullable<ProgressPageData["plan"]>): { text: string; good: boolean } {
  if (plan.status === "on_track") return { text: "ทันแผน", good: true };
  if (plan.status === "slightly_behind") return { text: `ช้าเล็กน้อย ${plan.daysBehind} วัน`, good: false };
  return { text: `ช้ากว่าแผน ${plan.daysBehind} วัน`, good: false };
}

function PlanCard({ plan }: { plan: NonNullable<ProgressPageData["plan"]> }) {
  const status = planStatus(plan);
  return (
    <Section title="แผน 365 วัน">
      <dl className="flex flex-col gap-2">
        <Row label="เรียนจบแล้ว">{plan.done} / {plan.total} บท</Row>
        {plan.courseComplete ? null : (
          <>
            <Row label="สถานะ">
              <span className={status.good ? "text-good-fg" : "text-fg"}>{status.text}</span>
            </Row>
            <Row label="คาดว่าจบ">{plan.projectedFinish ? thaiDate(plan.projectedFinish) : "ยังคำนวณวันจบไม่ได้"}</Row>
          </>
        )}
      </dl>
      {plan.courseComplete ? <p className="text-[15px] font-semibold text-good-fg">เรียนครบ {plan.total} วันแล้ว</p> : null}
    </Section>
  );
}

function WordsCard({ words }: { words: ProgressPageData["words"] }) {
  return (
    <Section title="คำศัพท์">
      <dl className="flex flex-col gap-2">
        <Row label="รู้จริง">{count(words.known)} คำ</Row>
        <Row label="เรียนแล้ว">{count(words.learned)} คำ</Row>
      </dl>
      {words.byLevel.length > 0 ? (
        <table className="w-full text-[15px]">
          <thead>
            <tr className="text-left text-sm text-muted">
              <th scope="col" className="py-1 font-medium">ระดับ <span lang="en">Oxford</span></th>
              <th scope="col" className="py-1 text-right font-medium">รู้จริง</th>
              <th scope="col" className="py-1 text-right font-medium">เรียนแล้ว</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line border-t border-line">
            {words.byLevel.map((l) => (
              <tr key={l.level}>
                <th scope="row" className="py-1.5 text-left font-semibold">{l.level === OUTSIDE_OXFORD ? <>นอก <span lang="en">Oxford 3000</span></> : <span lang="en">{l.level}</span>}</th>
                <td className="py-1.5 text-right">{count(l.known)}</td>
                <td className="py-1.5 text-right">{count(l.learned)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <p className="text-sm text-muted">รู้จริง = นึกออกทั้งอังกฤษเป็นไทยและไทยเป็นอังกฤษ และระบบคาดว่าจำได้เกิน 3 สัปดาห์</p>
      <Link href="/words" className="inline-flex min-h-11 min-w-11 items-center self-start text-[15px] font-medium text-accent underline underline-offset-4">ดูคำทั้งหมดในคลังคำ</Link>
    </Section>
  );
}

function CheckpointsCard({ checkpoints }: { checkpoints: ProgressPageData["checkpoints"] }) {
  return (
    <Section title="แบบทดสอบประจำเดือน">
      {checkpoints.length === 0 ? (
        <p className="text-[15px] text-muted">ยังไม่ได้ทำแบบทดสอบประจำเดือน ครั้งแรกเปิดหลังเรียนจบวันที่ 30</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {checkpoints.map((c) => (
            <li key={c.afterDay} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold">ครั้งที่ {checkpointNumber(c.afterDay)} · วันที่ 1–{c.afterDay}</span>
                <span className="block text-sm text-muted">ดีที่สุด {percentShown(c.best)}%{c.sittings > 1 ? ` · ${c.sittings} รอบ` : ""}</span>
              </span>
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-semibold ${c.passed ? "bg-good-soft text-good-fg" : "bg-surface text-muted"}`}
              >
                {c.passed ? "ผ่าน" : "ยังไม่ผ่าน"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function WeakPointsCard({ points }: { points: ProgressPageData["weakPoints"] }) {
  return (
    <Section title="จุดอ่อนที่ต้องแก้" aside={points.length > 0 ? `${points.length} จุด` : undefined}>
      {points.length === 0 ? (
        <p className="text-[15px] text-muted">ยังไม่พบจุดอ่อน (นับเมื่อตอบเรื่องเดียวกันอย่างน้อย 5 ข้อใน 14 วันล่าสุด และผิด 30% ขึ้นไป)</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {points.map((p) => (
            <li key={`${p.angle}:${p.key}`} className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="min-w-0 break-words text-[15px] font-semibold">
                {p.label.th}
                {p.label.en ? <>{" "}<span lang="en">{p.label.en}</span></> : null}
              </span>
              <span className="shrink-0 text-sm text-muted">ผิด {percentShown(p.errorRate)}%</span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/weak-points" className={buttonClass("secondary")}>ดูทั้งหมดและฝึก</Link>
    </Section>
  );
}

export default async function ProgressPage() {
  let data: ProgressPageData;
  let rewards: RewardsState | null;
  try {
    const userId = await getCurrentUserId();
    [data, rewards] = await Promise.all([
      getProgressPage(getDb(), userId, new Date()),
      // the totals only: they never need the pictures; a failed read only leaves the card out
      getRewards(getDb(), userId, new Date(), []).catch((e: unknown) => {
        rethrowIfSignedOut(e);
        console.error("Cannot read the rewards:", e);
        return null;
      }),
    ]);
  } catch (e) {
    return loadErrorScreen(e, "/progress", { underNav: true, log: "Cannot read the learner's progress:" });
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-6 pt-14">
      <h1 className="text-2xl leading-[1.4] font-bold tracking-tight">พัฒนาการ</h1>
      <LevelCard cefr={data.cefr} />
      {rewards ? <PointsLevelCard rewards={rewards} /> : null}
      {data.plan ? <PlanCard plan={data.plan} /> : null}
      <section aria-label="สตรีค">
        <dl className="grid grid-cols-2 gap-3">
          {[
            { label: "สตรีคต่อเนื่อง", value: `${data.streak.current} วัน` },
            { label: "สตรีคนานที่สุด", value: `${data.streak.longest} วัน` },
          ].map((s) => (
            <div key={s.label} className="flex flex-col-reverse gap-1 rounded-[20px] border border-line bg-card p-3">
              <dt className="text-sm text-muted">{s.label}</dt>
              <dd className="m-0 text-lg font-bold">{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <WordsCard words={data.words} />
      <CheckpointsCard checkpoints={data.checkpoints} />
      <WeakPointsCard points={data.weakPoints} />
      <ProgressHistory history={data.history} />
      <Link href="/progress/summary" className={buttonClass("secondary")}>สรุปผลการเรียนทั้งหลักสูตร</Link>
    </main>
  );
}
