"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { buttonClass } from "@/components/ui/button-styles";
import { getSyncSink, type HttpSink, type WaitingLearner } from "@/lib/offline/http-sink";

type SinkView = Pick<HttpSink, "getState" | "subscribe" | "discardAll">;

/** "5 ธ.ค. 2569 10:30" in the device's time zone. */
export function sinceText(at: number): string {
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(at));
}

const NONE: readonly WaitingLearner[] = [];

/** Another learner's answers waiting on this device (docs/plans/login-plan.md F.4). */
export function othersText(w: WaitingLearner): string {
  return `มีคำตอบของ ${w.name} ${w.count} รายการรอส่งในเครื่องนี้ จะส่งเมื่อ ${w.name} เข้าสู่ระบบในเครื่องนี้`;
}

/**
 * /settings: what is still waiting in the offline queue on this device, and the way out when it never empties (an item
 * the server keeps refusing blocks everything behind it, across restarts; docs/ARCHITECTURE.md 5.1). Discarding takes two
 * explicit taps (no browser dialog) and says plainly that those answers will not be saved. Another learner's answers waiting
 * here are only told (whose, how many): they are sent when that learner signs in on this device and cannot be discarded
 * here (docs/plans/login-plan.md F.4). Absent while nothing waits.
 */
export function PendingQueueCard({ sink }: { sink?: SinkView }) {
  const s = sink ?? getSyncSink();
  const pending = useSyncExternalStore(s.subscribe, () => s.getState().pending, () => 0);
  const oldestAt = useSyncExternalStore(s.subscribe, () => s.getState().oldestAt ?? null, () => null);
  const others = useSyncExternalStore(s.subscribe, () => s.getState().others ?? NONE, () => NONE);
  const [confirming, setConfirming] = useState(false);
  const headingId = useId();
  const warningRef = useRef<HTMLParagraphElement>(null);
  const discardRef = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!moved.current) return;
    if (confirming) warningRef.current?.focus();
    else discardRef.current?.focus();
  }, [confirming]);

  if (pending === 0 && others.length === 0) return null;
  const step = (next: boolean) => {
    moved.current = true;
    setConfirming(next);
  };
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-5">
      <h2 id={headingId} className="text-lg font-bold">
        รายการที่รอส่ง
      </h2>
      {others.map((w) => (
        <p key={w.id} className="text-sm text-fg">
          {othersText(w)}
        </p>
      ))}
      {pending > 0 && (
        <>
          <p className="text-sm text-fg">
            มี {pending} รายการที่ยังไม่ได้ส่งขึ้นเซิร์ฟเวอร์{oldestAt !== null ? ` ค้างตั้งแต่ ${sinceText(oldestAt)}` : ""}
          </p>
          <p className="text-sm text-muted">
            เก็บไว้ในเครื่องนี้ และแอปจะส่งให้เองเมื่อเชื่อมต่อได้ ถ้าค้างนานผิดปกติจนบันทึกอย่างอื่นไม่ได้ ทิ้งรายการเหล่านี้ได้ที่นี่
          </p>
        </>
      )}
      {pending === 0 ? null : confirming ? (
        <>
          <p ref={warningRef} tabIndex={-1} className="rounded-xl border border-bad/40 bg-bad-soft p-3.5 text-sm text-bad-fg">
            คำตอบและผลการเรียนทั้ง {pending} รายการจะไม่ถูกบันทึก และเอากลับมาไม่ได้
          </p>
          <button type="button" className={buttonClass("primary")} onClick={() => s.discardAll()}>
            ยืนยัน ทิ้ง {pending} รายการ
          </button>
          <button type="button" className={buttonClass("secondary")} onClick={() => step(false)}>
            ยกเลิก
          </button>
        </>
      ) : (
        <button ref={discardRef} type="button" className={buttonClass("secondary")} onClick={() => step(true)}>
          ทิ้งรายการที่ค้างส่ง
        </button>
      )}
    </section>
  );
}
