"use client";
// Today's check-in on the home page (docs/PROGRESS.md section 8): one point, once per local date, through the offline queue
// (a request id the queue and the server both deduplicate). A secondary button: the accent stays on today's lesson. Once
// checked in, a quiet line (a check-in is not a result, so no green).
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { SECONDARY_BUTTON } from "@/components/home/parts";
import { newId as realNewId } from "@/lib/attempts/contract";
import { getSyncSink, type HttpSink } from "@/lib/offline/http-sink";
import { POINTS_PER_CHECK_IN } from "@/lib/rewards/config";
import type { CheckInRequest } from "@/lib/rewards/contract";

type CheckInSink = Pick<HttpSink, "checkIn" | "getState" | "subscribe">;
type State = "idle" | "sending" | "done" | "queued" | "failed" | "refused";

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

const QUIET = "flex min-h-11 items-center gap-2 px-1 text-sm leading-[1.6] text-muted";

export function CheckInButton({ checkedInToday, sink: given, now = () => new Date(), newId = realNewId }: { checkedInToday: boolean; sink?: CheckInSink; now?: () => Date; newId?: () => string }) {
  const router = useRouter();
  const [sink] = useState<CheckInSink>(() => given ?? getSyncSink());
  const waiting = useSyncExternalStore(sink.subscribe, () => (sink.getState().pendingCheckIns ?? 0) > 0, () => false);
  const [state, setState] = useState<State>("idle");
  const [req, setReq] = useState<CheckInRequest | null>(null);

  // a check-in waiting in the queue was sent: it is done; read the page again for the server's numbers
  useEffect(() => {
    let last = sink.getState().pendingCheckIns ?? 0;
    return sink.subscribe(() => {
      const now = sink.getState().pendingCheckIns ?? 0;
      if (last > 0 && now === 0) {
        setState("done");
        router.refresh();
      }
      last = now;
    });
  }, [sink, router]);

  // done from the server (today's row) or from this page; waiting from the queue (also after a reload), never the button then
  if (checkedInToday || state === "done") {
    return (
      <p role="status" className={QUIET}>
        <CheckIcon />
        <span>เช็คอินวันนี้แล้ว</span>
      </p>
    );
  }
  if (state === "queued" || waiting) {
    return (
      <p role="status" className={QUIET}>
        <CheckIcon />
        <span>เช็คอินแล้ว จะส่งเมื่อกลับมาออนไลน์</span>
      </p>
    );
  }

  const send = async () => {
    // a failure keeps the request (the same id again); a refusal starts a new one
    const r = state === "failed" && req ? req : { id: newId(), checkedInAt: now().toISOString() };
    setReq(r);
    setState("sending");
    try {
      const result = await sink.checkIn(r);
      if (result.status === "done") {
        setState("done");
        router.refresh();
      } else setState(result.status === "queued" ? "queued" : "refused");
    } catch {
      setState("failed");
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => void send()} disabled={state === "sending"} className={`${SECONDARY_BUTTON} disabled:text-muted`}>
        {state === "sending" ? "กำลังเช็คอิน…" : `เช็คอินวันนี้ +${POINTS_PER_CHECK_IN} แต้ม`}
      </button>
      {(state === "failed" || state === "refused") && (
        <p role="alert" className="px-1 text-sm leading-[1.6] text-bad-fg">เช็คอินไม่สำเร็จ ลองอีกครั้งได้</p>
      )}
    </div>
  );
}
