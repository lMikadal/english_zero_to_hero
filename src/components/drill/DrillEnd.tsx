"use client";
// The screens after the last item of a drill or a retest (docs/PROGRESS.md 3.1). The drill score is the device's own grading.
// The retest verdict is given only once every answer is confirmed stored by the server (same pass rule as the server):
// while one is still queued it says so, and when one was refused it says so instead of a verdict. The links to the next
// drill or retest wait until the queue is empty, because those pages count the stored answers to pick the round.
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { percentShown } from "@/components/checkpoint/view";
import { UnsavedNote } from "@/components/player/UnsavedNote";
import { buttonClass } from "@/components/ui/button-styles";
import { StatusScreen } from "@/components/ui/StatusScreen";
import { getSyncSink, type HttpSink } from "@/lib/offline/http-sink";
import { drillHref, retestOutcome, WEAK_POINTS_PATH } from "./view";

type SinkView = Pick<HttpSink, "getState" | "subscribe">;
/** One answer on the end screen: its score and whether the server has stored it, still has it queued, or refused it. */
export type EndAnswer = { score: number | null; state: "stored" | "pending" | "rejected" };

/** Answers still waiting in the offline queue (0 when the page has no queue). */
function usePendingAttempts(sink: SinkView | undefined): number {
  const view = sink ?? getSyncSink();
  return useSyncExternalStore(view.subscribe, () => view.getState().pendingAttempts, () => 0);
}

/** A link to a page that counts stored answers: shown disabled, with the reason, while answers are still queued. */
function NextLink({ href, children, primary, waiting }: { href: string; children: string; primary: boolean; waiting: boolean }) {
  const cls = buttonClass(primary ? "primary" : "secondary");
  if (!waiting) return <Link href={href} className={cls}>{children}</Link>;
  return <span aria-disabled="true" className={`${cls} cursor-not-allowed opacity-50`}>{children}</span>;
}
const WAIT_NOTE = "รอส่งคำตอบให้ครบก่อน แล้วจึงไปต่อได้";
const TEXT = "text-[15px] leading-relaxed text-muted";
/** 6.5 for partial credit (a matching item half right), whole numbers otherwise. */
const amount = (n: number) => String(Math.round(n * 10) / 10);

export function DrillEnd({ tag, answered, sink }: { tag: string; answered: EndAnswer[]; sink?: SinkView }) {
  const waiting = usePendingAttempts(sink) > 0;
  const graded = answered.flatMap((a) => (a.score === null ? [] : [a.score]));
  const right = graded.reduce((s, a) => s + a, 0);
  return (
    <StatusScreen
      icon="✓"
      title="จบบทฝึกแล้ว"
      actions={
        <>
          <NextLink href={drillHref(tag, "retest")} primary waiting={waiting}>ทำบททดสอบ</NextLink>
          <Link href={WEAK_POINTS_PATH} className={buttonClass("secondary")}>กลับไปหน้าจุดอ่อน</Link>
        </>
      }
    >
      {graded.length > 0 ? <p className="text-lg font-semibold text-fg">ตอบถูก {percentShown(right / graded.length)}% ของ {graded.length} ข้อที่ตรวจได้</p> : null}
      <p className={TEXT}>บททดสอบมี 8 ข้อที่ไม่ซ้ำกับบทฝึก ไม่มีเฉลยระหว่างทำ ผ่านเมื่อตอบถูกอย่างน้อย 7 ข้อ</p>
      {waiting ? <p className={TEXT}>{WAIT_NOTE}</p> : null}
      <UnsavedNote sink={sink} />
    </StatusScreen>
  );
}

export function RetestEnd({
  tag, answered, today, priorPassOn, before, earlier, sink,
}: {
  tag: string;
  answered: EndAnswer[];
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
  const waiting = usePendingAttempts(sink) > 0;
  const rejected = answered.filter((a) => a.state === "rejected").length;
  const pending = answered.some((a) => a.state === "pending");
  const back = <Link href={WEAK_POINTS_PATH} className={buttonClass("primary")}>กลับไปหน้าจุดอ่อน</Link>;

  if (rejected > 0) {
    return (
      <StatusScreen icon="!" title="สรุปผลบททดสอบไม่ได้" actions={back}>
        <p className={TEXT}>ระบบไม่รับคำตอบ {rejected} ข้อ (เช่น ทำคร่อมเที่ยงคืน ชุดข้อของวันใหม่จึงเปลี่ยนไป หรือส่งคำตอบซ้ำ) จึงไม่นับบททดสอบนี้ ลองทำบททดสอบอีกครั้งจากหน้าจุดอ่อน</p>
        <UnsavedNote sink={sink} />
      </StatusScreen>
    );
  }
  if (pending) {
    return (
      <StatusScreen icon="…" title="ส่งคำตอบยังไม่ครบ" actions={back}>
        <p className={TEXT}>จะสรุปผลเมื่อส่งคำตอบครบ ระหว่างนี้อย่าปิดหน้านี้</p>
        <UnsavedNote sink={sink} />
      </StatusScreen>
    );
  }

  const o = retestOutcome(answered.map((a) => a.score), tag, priorPassOn, today);
  const last = earlier.at(-1);
  return (
    <StatusScreen
      icon={o.passed ? "✓" : "↻"}
      title={o.passed ? "ผ่านบททดสอบ" : "ยังไม่ผ่าน"}
      actions={
        <>
          {o.verdict === "practice_again" ? <NextLink href={drillHref(tag, "drill")} primary waiting={waiting}>ฝึกอีกรอบ</NextLink> : null}
          <Link href={WEAK_POINTS_PATH} className={buttonClass(o.verdict === "practice_again" ? "secondary" : "primary")}>กลับไปหน้าจุดอ่อน</Link>
        </>
      }
    >
      <p className="text-lg font-semibold text-fg">ตอบถูก {amount(o.right)} จาก {o.graded} ข้อ ({percentShown(o.score)}%)</p>
      <dl className="flex w-full flex-col gap-1.5 rounded-[20px] border border-line bg-card p-4 text-left text-[15px]">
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
      {waiting && o.verdict === "practice_again" ? <p className={TEXT}>{WAIT_NOTE}</p> : null}
      <UnsavedNote sink={sink} />
    </StatusScreen>
  );
}
