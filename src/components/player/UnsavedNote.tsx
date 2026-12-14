"use client";
// What is still waiting in the offline queue, told to the learner in Thai. Two cases (docs/ARCHITECTURE.md 5.1):
// - the queue is kept on this device (`durable`, IndexedDB works): nothing is lost if the app closes, so no leave prompt;
//   the note says the answers are kept here and will be sent when the connection is back;
// - it is not (no IndexedDB, private mode that refuses it, a store that failed): answers still waiting are lost if the tab
//   closes, so while something is pending ask the browser to confirm leaving (the standard beforeunload prompt, never
//   alert/confirm) and the note says not to close the page.
//
// The session ended (docs/plans/login-plan.md F.4, I, L.7): the queue heard 401 signed_out (expired, a new password, the
// learner removed, a sign-out in another tab) or 401 wrong_learner (another learner signed in on this device in another tab).
// The note then says so instead, with a link to /login?next=<this page>. Nothing else changes: the items stay queued, the page
// does not reload or leave by itself; after signing in (a full page load) the new queue sends them. Not shown while merely
// offline (no 401 was heard), nor with nothing waiting.
import { useEffect, useSyncExternalStore } from "react";
import { safeNextPath } from "@/lib/auth/next-path";
import { getSyncSink, type HttpSink } from "@/lib/offline/http-sink";

type SinkView = Pick<HttpSink, "getState" | "subscribe">;

function usePending(sink: SinkView): { pending: number; attempts: number; reviews: number; reviewCompletions: number; bonus: number; checkIns: number; pieces: number; durable: boolean } {
  const pending = useSyncExternalStore(sink.subscribe, () => sink.getState().pending, () => 0);
  const attempts = useSyncExternalStore(sink.subscribe, () => sink.getState().pendingAttempts, () => 0);
  const reviews = useSyncExternalStore(sink.subscribe, () => sink.getState().pendingReviews, () => 0);
  const reviewCompletions = useSyncExternalStore(sink.subscribe, () => sink.getState().pendingReviewCompletions, () => 0);
  const bonus = useSyncExternalStore(sink.subscribe, () => sink.getState().pendingBonus ?? 0, () => 0);
  const checkIns = useSyncExternalStore(sink.subscribe, () => sink.getState().pendingCheckIns ?? 0, () => 0);
  const pieces = useSyncExternalStore(sink.subscribe, () => sink.getState().pendingPieces ?? 0, () => 0);
  const durable = useSyncExternalStore(sink.subscribe, () => sink.getState().durable === true, () => false);
  useEffect(() => {
    if (pending === 0 || durable) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ""; // legacy browsers need this to show the prompt
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending, durable]);
  return { pending, attempts, reviews, reviewCompletions, bonus, checkIns, pieces, durable };
}

/** Only the beforeunload guard (used while the lesson is playing, where the note would be noise). */
export function UnsavedGuard({ sink }: { sink?: SinkView }) {
  usePending(sink ?? getSyncSink());
  return null;
}

/**
 * What is unsaved is read from the sink only: answers and reviews waiting are counted in their own words, and a
 * completion that is waiting alone is named by its kind (a review completion says so on every page). The page the note
 * is on does not decide the wording: a lesson completion waiting on /review is still a lesson.
 */
export function UnsavedNote({ sink }: { sink?: SinkView }) {
  const s = sink ?? getSyncSink();
  const { pending, attempts, reviews, reviewCompletions, bonus, checkIns, pieces, durable } = usePending(s);
  const refusal = useSyncExternalStore(
    s.subscribe,
    () => (s.getState().signedOut ? "signed_out" : s.getState().wrongLearner ? "wrong_learner" : null),
    () => null,
  );
  const learnerName = useSyncExternalStore(s.subscribe, () => s.getState().learnerName ?? "", () => "");
  if (pending === 0) return null;
  if (refusal !== null) return <SignedOutNote pending={pending} durable={durable} wrongLearner={refusal === "wrong_learner"} learnerName={learnerName} />;
  // what is waiting (from the counts), then how it waits (kept on this device, or only in this open page)
  const not = durable ? "ยังไม่ได้ส่ง" : "ยังไม่ได้บันทึก";
  const what =
    attempts > 0 ? `มีคำตอบ ${attempts} ข้อที่${not}`
    : reviews > 0 ? `มีผลการทวนคำศัพท์ ${reviews} ใบที่${not}`
    : reviewCompletions === pending ? `มีผลการทวนคำศัพท์ที่${not}`
    : bonus === pending ? `มีคำเสริมที่เรียนแล้ว${not}`
    // the check-in and jigsaw pieces (home page, /rewards) waiting with nothing else
    : checkIns + pieces === pending && pieces === 0 ? `มีการเช็คอินที่${not}`
    : checkIns + pieces === pending && checkIns === 0 ? `มีชิ้นจิ๊กซอว์ ${pieces} ชิ้นที่${not}`
    : checkIns + pieces === pending ? `มีการเช็คอินและชิ้นจิ๊กซอว์ที่${not}`
    : `มีผลบทเรียนที่${not}`;
  const text = `${what} ${durable ? "เก็บไว้ในเครื่องนี้แล้ว จะส่งให้เองเมื่อกลับมาออนไลน์" : "อย่าปิดหน้านี้"}`;
  return (
    <p role="status" className="rounded-[20px] bg-hint-soft px-4 py-3 text-sm leading-[1.6] text-hint-fg">
      {text}
    </p>
  );
}

/** The text of the signed-out bar (exported for docs/FEATURE_MAP.md and the e2e). */
export function signedOutText({ pending, durable, wrongLearner, learnerName }: { pending: number; durable: boolean; wrongLearner: boolean; learnerName: string }): string {
  if (!wrongLearner) {
    return durable
      ? `หลุดจากระบบแล้ว มี ${pending} รายการยังไม่ได้ส่ง เก็บไว้ในเครื่องนี้แล้ว จะส่งเมื่อเข้าสู่ระบบอีกครั้ง`
      : `หลุดจากระบบแล้ว มี ${pending} รายการยังไม่ได้บันทึก ถ้าออกจากหน้านี้เพื่อเข้าสู่ระบบ รายการเหล่านี้จะหาย`;
  }
  const name = learnerName.trim();
  const whose = name ? `ของ ${name} ` : "ของหน้านี้";
  return durable
    ? `มีผู้เรียนอีกคนเข้าสู่ระบบในเครื่องนี้ มี ${pending} รายการ${whose}ยังไม่ได้ส่ง เก็บไว้ในเครื่องนี้แล้ว จะส่งเมื่อ ${name || "คนที่ตอบ"} เข้าสู่ระบบอีกครั้ง`
    : `มีผู้เรียนอีกคนเข้าสู่ระบบในเครื่องนี้ มี ${pending} รายการ${whose}ยังไม่ได้บันทึก ถ้าออกจากหน้านี้ รายการเหล่านี้จะหาย`;
}

/** Rendered only on the client (the server snapshot has nothing pending), so `location` is there. */
function SignedOutNote(props: { pending: number; durable: boolean; wrongLearner: boolean; learnerName: string }) {
  const next = safeNextPath(window.location.pathname + window.location.search);
  return (
    <div role="status" className="flex flex-col gap-1 rounded-[20px] bg-hint-soft px-4 py-3 text-sm leading-[1.6] text-hint-fg">
      <p>{signedOutText(props)}</p>
      {/* a plain link: a full page load to /login, which makes a full load of `next` after signing in */}
      <a href={`/login?next=${encodeURIComponent(next)}`} className="flex min-h-11 items-center self-start font-semibold underline">
        เข้าสู่ระบบ
      </a>
    </div>
  );
}
