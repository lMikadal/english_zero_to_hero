"use client";
import { useSyncExternalStore } from "react";
import { SegmentedChoice } from "@/components/ui/SegmentedChoice";
import { speedCookie, storedSpeed, type Speed } from "@/lib/audio/speed";

const OPTIONS = [{ value: "normal", label: "ปกติ" }, { value: "slow", label: "ช้าลงเล็กน้อย" }] as const;

// The cookie is the source of truth, as in ThemePicker: read on every render, and re-read when a choice is made here or
// the browser shows the page again from its back/forward cache.
const listeners = new Set<() => void>();
function subscribe(onChange: () => void): () => void {
  const onPageShow = (e: PageTransitionEvent) => {
    if (e.persisted) onChange();
  };
  listeners.add(onChange);
  window.addEventListener("pageshow", onPageShow);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("pageshow", onPageShow);
  };
}
const nothingOnServer = () => null;

/** Speed of the "ฟัง" button on this device. Lessons read the cookie when they are opened. */
export function SpeedPicker({ initial }: { initial: Speed }) {
  const speed = useSyncExternalStore(subscribe, storedSpeed, nothingOnServer) ?? initial;
  const choose = (s: Speed) => {
    document.cookie = speedCookie(s);
    for (const cb of [...listeners]) cb();
  };
  return (
    <SegmentedChoice label="ความเร็วของปุ่มฟัง" name="speed" options={OPTIONS} value={speed} onChange={choose}>
      <p className="text-sm text-muted">ปุ่ม &quot;ฟังช้า&quot; ช้าเท่าเดิมเสมอ จำไว้ในอุปกรณ์นี้</p>
    </SegmentedChoice>
  );
}
