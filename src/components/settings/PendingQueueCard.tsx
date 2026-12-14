"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { buttonClass } from "@/components/ui/button-styles";
import { getSyncSink, type HttpSink, type WaitingLearner } from "@/lib/offline/http-sink";

type SinkView = Pick<HttpSink, "getState" | "subscribe" | "discardAll"> & Partial<Pick<HttpSink, "refreshWaiting" | "discardOthers">>;

/** "5 ธ.ค. 2569 10:30" in the device's time zone. */
export function sinceText(at: number): string {
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(at));
}

const NONE: readonly WaitingLearner[] = [];

/** Who another learner is when their records carry no name. */
export const OTHER_LEARNER = "ผู้เรียนอีกคน";

/** Another learner's answers waiting on this device (docs/plans/login-plan.md F.4). */
export function othersText(w: WaitingLearner): string {
  const name = w.name.trim() || OTHER_LEARNER;
  return `มีคำตอบของ ${name} ${w.count} รายการรอส่งในเครื่องนี้ จะส่งเมื่อ ${name} เข้าสู่ระบบในเครื่องนี้`;
}

/** Records nobody will send (learner unreadable, or unreadable by this build): never invisible. */
export const unreadableText = (n: number) => `มี ${n} รายการที่อ่านไม่ได้ในเครื่องนี้ เก็บไว้ในเครื่องนี้ และจะไม่ถูกส่ง`;

/** The server refused the waiting answers as another learner's (401 wrong_learner). */
export const WRONG_LEARNER_TEXT = `คำตอบที่รอส่งเป็นของ${OTHER_LEARNER} เก็บไว้ในเครื่องนี้ และจะส่งเมื่อคนนั้นเข้าสู่ระบบในเครื่องนี้`;

/** The owner's second step for another learner's answers (docs/plans/login-plan.md F.4, last row). */
export const othersDiscardWarning = (w: WaitingLearner) => {
  const name = w.name.trim() || OTHER_LEARNER;
  return `คำตอบของ ${name} ${w.count} รายการจะไม่ถูกส่ง และเอากลับมาไม่ได้ ทิ้งเมื่อบัญชีของ ${name} ถูกลบแล้วเท่านั้น (ส่งไม่ได้อีก)`;
};

/**
 * Another learner's answers waiting here: the line, and for the OWNER only a two-step "drop them" (that learner was removed
 * with make prod-user-remove, so they can never be sent; nobody else may drop someone else's answers).
 */
function OtherLearner({ w, canDiscard, onDiscard }: { w: WaitingLearner; canDiscard: boolean; onDiscard: () => void }) {
  const name = w.name.trim() || OTHER_LEARNER;
  const [confirming, setConfirming] = useState(false);
  const warningRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (confirming) warningRef.current?.focus();
  }, [confirming]);
  return (
    <>
      <p className="text-sm text-fg">{othersText(w)}</p>
      {!canDiscard ? null : confirming ? (
        <>
          <p ref={warningRef} tabIndex={-1} className="rounded-xl border border-bad/40 bg-bad-soft p-3.5 text-sm text-bad-fg">
            {othersDiscardWarning(w)}
          </p>
          <button type="button" className={buttonClass("primary")} onClick={onDiscard}>
            ยืนยัน ทิ้งรายการของ {name} {w.count} รายการ
          </button>
          <button type="button" className={buttonClass("secondary")} onClick={() => setConfirming(false)}>
            ยกเลิก
          </button>
        </>
      ) : (
        <button type="button" className={buttonClass("secondary")} onClick={() => setConfirming(true)}>
          ทิ้งรายการของ {name}
        </button>
      )}
    </>
  );
}

/**
 * /settings: what is still waiting in the offline queue on this device, and the way out when it never empties (an item
 * the server keeps refusing blocks everything behind it, across restarts; docs/ARCHITECTURE.md 5.1). Discarding takes two
 * explicit taps (no browser dialog) and says plainly that those answers will not be saved. Another learner's answers waiting
 * here are only told (whose, how many): they are sent when that learner signs in on this device and cannot be discarded
 * here (docs/plans/login-plan.md F.4), except by the owner (`isOwner`), in two steps. Absent while nothing waits.
 */
export function PendingQueueCard({ sink, isOwner = false }: { sink?: SinkView; isOwner?: boolean }) {
  const s = sink ?? getSyncSink();
  const pending = useSyncExternalStore(s.subscribe, () => s.getState().pending, () => 0);
  const oldestAt = useSyncExternalStore(s.subscribe, () => s.getState().oldestAt ?? null, () => null);
  const others = useSyncExternalStore(s.subscribe, () => s.getState().others ?? NONE, () => NONE);
  const unreadable = useSyncExternalStore(s.subscribe, () => s.getState().unreadable ?? 0, () => 0);
  const wrongLearner = useSyncExternalStore(s.subscribe, () => s.getState().wrongLearner ?? false, () => false);
  // another tab may have added or sent items since the sink last counted
  useEffect(() => void s.refreshWaiting?.(), [s]);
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

  if (pending === 0 && others.length === 0 && unreadable === 0) return null;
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
        <OtherLearner key={w.id} w={w} canDiscard={isOwner && s.discardOthers !== undefined} onDiscard={() => s.discardOthers?.(w.id)} />
      ))}
      {pending > 0 && wrongLearner && <p className="text-sm text-fg">{WRONG_LEARNER_TEXT}</p>}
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
      {unreadable > 0 && <p className="text-sm text-muted">{unreadableText(unreadable)}</p>}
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
