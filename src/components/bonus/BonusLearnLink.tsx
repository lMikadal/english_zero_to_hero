"use client";
// The /practice button to /bonus. While a bonus batch is still waiting in the offline queue, the server has not stored its
// cards yet, so /bonus would offer the SAME words again: the button is replaced by the queued note until it is sent.
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { getSyncSink, type HttpSink } from "@/lib/offline/http-sink";

type SinkView = Pick<HttpSink, "getState" | "subscribe">;

/** True while a bonus batch is queued (in-memory queue of this tab). */
export function usePendingBonus(sink?: SinkView): boolean {
  const s = sink ?? getSyncSink();
  return useSyncExternalStore(s.subscribe, () => (s.getState().pendingBonus ?? 0) > 0, () => false);
}

export function BonusLearnLink({ label, sink }: { label: string; sink?: SinkView }) {
  if (usePendingBonus(sink)) {
    return <p className="rounded-xl border border-hint/40 bg-hint-soft p-3.5 text-sm text-hint-fg">จะบันทึกเมื่อออนไลน์</p>;
  }
  return (
    <Link href="/bonus" className="inline-flex min-h-12 min-w-11 items-center justify-center rounded-xl bg-accent px-5 text-[15px] font-medium text-on-accent">
      {label}
    </Link>
  );
}
