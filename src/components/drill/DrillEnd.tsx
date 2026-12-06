"use client";
// The screens after the last item of a drill or a retest (docs/PROGRESS.md 3.1). The numbers are computed on the device from
// its own grading (the same gradeExercise and pass rule as the server): the answers may still be on their way.
import Link from "next/link";
import { percentShown } from "@/components/checkpoint/view";
import { UnsavedNote } from "@/components/player/UnsavedNote";
import { buttonClass } from "@/components/ui/button-styles";
import { StatusScreen } from "@/components/ui/StatusScreen";
import type { HttpSink } from "@/lib/offline/http-sink";
import type { DrillAnswered } from "./DrillPlayer";
import { drillHref, retestOutcome, WEAK_POINTS_PATH } from "./view";

type SinkView = Pick<HttpSink, "getState" | "subscribe">;
const TEXT = "text-[15px] leading-relaxed text-muted";
/** 6.5 for partial credit (a matching item half right), whole numbers otherwise. */
const amount = (n: number) => String(Math.round(n * 10) / 10);

export function DrillEnd({ tag, answered, sink }: { tag: string; answered: DrillAnswered[]; sink?: SinkView }) {
  const graded = answered.filter((a): a is { score: number } => a.score !== null);
  const right = graded.reduce((s, a) => s + a.score, 0);
  return (
    <StatusScreen
      icon="✓"
      title="จบบทฝึกแล้ว"
      actions={
        <>
          <Link href={drillHref(tag, "retest")} className={buttonClass("primary")}>ทำบททดสอบ</Link>
          <Link href={WEAK_POINTS_PATH} className={buttonClass("secondary")}>กลับไปหน้าจุดอ่อน</Link>
        </>
      }
    >
      {graded.length > 0 ? <p className="text-lg font-semibold text-fg">ตอบถูก {amount(right)} จาก {graded.length} ข้อที่ตรวจได้</p> : null}
      <p className={TEXT}>บททดสอบมี 8 ข้อที่ไม่ซ้ำกับบทฝึก ไม่มีเฉลยระหว่างทำ ผ่านเมื่อตอบถูกอย่างน้อย 7 ข้อ</p>
      <UnsavedNote sink={sink} />
    </StatusScreen>
  );
}

export function RetestEnd({
  tag, answered, today, priorPassOn, before, earlier, sink,
}: {
  tag: string;
  answered: DrillAnswered[];
  /** The learner's local date the retest was built for. */
  today: string;
  /** Local date of the last passed retest of the current cycle, or null. */
  priorPassOn: string | null;
  /** The weak point's error rate in lessons when the retest started (the "before practice" number). */
  before: number;
  /** Scores (0..1) of this weakness's earlier retests, oldest first. */
  earlier: number[];
  sink?: SinkView;
}) {
  const o = retestOutcome(answered.map((a) => a.score), tag, priorPassOn, today);
  const last = earlier.at(-1);
  return (
    <StatusScreen
      icon={o.passed ? "✓" : "↻"}
      title={o.passed ? "ผ่านบททดสอบ" : "ยังไม่ผ่าน"}
      actions={
        <>
          {o.verdict === "practice_again" ? <Link href={drillHref(tag, "drill")} className={buttonClass("primary")}>ฝึกอีกรอบ</Link> : null}
          <Link href={WEAK_POINTS_PATH} className={buttonClass(o.verdict === "practice_again" ? "secondary" : "primary")}>กลับไปหน้าจุดอ่อน</Link>
        </>
      }
    >
      <p className="text-lg font-semibold text-fg">ตอบถูก {amount(o.right)} จาก {o.graded} ข้อ ({percentShown(o.score)}%)</p>
      <dl className="flex w-full flex-col gap-1.5 rounded-2xl border border-line bg-card p-4 text-left text-[15px]">
        <div className="flex justify-between gap-3">
          <dt className="text-muted">ก่อนฝึก ตอบถูกในบทเรียนประมาณ</dt>
          <dd className="m-0 font-semibold">{percentShown(1 - before)}%</dd>
        </div>
        {last !== undefined ? (
          <div className="flex justify-between gap-3">
            <dt className="text-muted">บททดสอบครั้งก่อน</dt>
            <dd className="m-0 font-semibold">{percentShown(last)}%</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-3">
          <dt className="text-muted">บททดสอบครั้งนี้</dt>
          <dd className="m-0 font-semibold">{percentShown(o.score)}%</dd>
        </div>
      </dl>
      <p className={TEXT}>
        {o.verdict === "fixed"
          ? "ผ่านบททดสอบครบ 2 วันแล้ว จุดอ่อนนี้แก้ได้แล้ว ถ้ากลับมาผิดบ่อยในบทเรียนอีก แอปจะแจ้งให้ฝึกใหม่"
          : o.verdict === "again_another_day"
            ? "ทดสอบซ้ำอีกครั้งในวันอื่น (ตั้งแต่พรุ่งนี้) ถ้าผ่านอีกครั้ง จุดอ่อนนี้จะถือว่าแก้ได้แล้ว"
            : "ผ่านเมื่อตอบถูกอย่างน้อย 7 จาก 8 ข้อ ฝึกอีกรอบด้วยข้อชุดใหม่ แล้วทำบททดสอบชุดใหม่"}
      </p>
      <UnsavedNote sink={sink} />
    </StatusScreen>
  );
}
