"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { SegmentedChoice } from "@/components/ui/SegmentedChoice";
import type { Accent } from "@/lib/audio/source";

const OPTIONS = [{ value: "us", label: "อเมริกัน" }, { value: "uk", label: "อังกฤษ" }] as const;

/**
 * The learner's accent (profiles.accent): the voice of every listen button and the IPA shown with words. Shown at once,
 * saved with one request; when that fails the choice goes back to what the server has. Only the newest choice counts.
 */
export function AccentPicker({ initial }: { initial: Accent }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [shown, setShown] = useState(initial);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const latest = useRef(0);

  const choose = (accent: Accent) => {
    const mine = ++latest.current;
    setShown(accent);
    setState("saving");
    fetch("/api/settings/accent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accent }) })
      .then((res) => {
        if (!res.ok) throw new Error(`status ${res.status}`);
        if (mine !== latest.current) return;
        setSaved(accent);
        setState("saved");
        router.refresh(); // pages already rendered with the old accent are read again
      })
      .catch(() => {
        if (mine !== latest.current) return;
        setShown(saved);
        setState("failed");
      });
  };

  return (
    <SegmentedChoice label="สำเนียงเสียงอ่าน" name="accent" options={OPTIONS} value={shown} onChange={choose}>
      <p className="text-sm text-muted">ใช้กับเสียงของปุ่มฟังและสัทอักษรของคำศัพท์ ใช้ค่าเดียวกันทุกอุปกรณ์</p>
      {state === "saved" && <p role="status" className="text-sm text-good-fg">บันทึกแล้ว</p>}
      {state === "failed" && <p role="alert" className="text-sm text-bad-fg">บันทึกไม่ได้ ตรวจอินเทอร์เน็ตแล้วเลือกอีกครั้ง</p>}
    </SegmentedChoice>
  );
}
