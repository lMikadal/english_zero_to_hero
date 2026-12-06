"use client";
// Client boundary of /weak-points/drill and /weak-points/retest: the sink is created here (functions cannot cross from a server
// component). The screen (intro, then the player and its end screen) is state read once at mount; nothing is written to the
// address bar.
import Link from "next/link";
import { useState } from "react";
import type { VocabLookup } from "@/components/exercises/types";
import { UnsavedGuard } from "@/components/player/UnsavedNote";
import { buttonClass } from "@/components/ui/button-styles";
import { StatusScreen } from "@/components/ui/StatusScreen";
import { percentShown } from "@/components/checkpoint/view";
import type { DrillMeta } from "@/lib/attempts/contract";
import type { DrillItem, DrillMode } from "@/lib/drills/types";
import { getSyncSink, type HttpSink } from "@/lib/offline/http-sink";
import type { SyncSink } from "@/lib/offline/sink";
import type { WeakPointLabel } from "@/lib/progress/labels";
import type { Angle } from "@/lib/progress/weakness";
import { DrillEnd, RetestEnd } from "./DrillEnd";
import { DrillPlayer } from "./DrillPlayer";
import { explanationTh, WEAK_POINTS_PATH } from "./view";

export type DrillAppProps = {
  mode: DrillMode;
  items: DrillItem[];
  vocab: VocabLookup;
  meta: DrillMeta;
  angle: Angle;
  label: WeakPointLabel;
  /** The error rate in lessons now (shown as "before practice"). */
  before: number;
  /** Scores of the earlier retests, oldest first. */
  earlier: number[];
  priorPassOn: string | null;
  /** Tests pass fakes; the page uses the app-wide queue. */
  sink?: SyncSink;
  unsaved?: Pick<HttpSink, "getState" | "subscribe">;
};

const TEXT = "text-[15px] leading-relaxed text-muted";

export function DrillApp({ mode, items, vocab, meta, angle, label, before, earlier, priorPassOn, sink: sinkProp, unsaved }: DrillAppProps) {
  const [playing, setPlaying] = useState(false);
  const [sink] = useState<SyncSink>(() => sinkProp ?? getSyncSink());
  const view = unsaved ?? (sinkProp ? undefined : getSyncSink());
  const name = `${label.th}${label.en ? ` ${label.en}` : ""}`;
  const retest = mode === "retest";

  if (!playing) {
    return (
      <StatusScreen
        title={<>{retest ? "บททดสอบ" : "บทฝึก"}: {label.th}{label.en ? <>{" "}<span lang="en">{label.en}</span></> : null}</>}
        actions={
          <>
            <button type="button" onClick={() => setPlaying(true)} className={buttonClass("primary")}>{retest ? "เริ่มทดสอบ" : "เริ่มฝึก"}</button>
            <Link href={WEAK_POINTS_PATH} className={buttonClass("secondary")}>กลับไปหน้าจุดอ่อน</Link>
          </>
        }
      >
        {retest ? (
          <>
            <p className={TEXT}>{items.length} ข้อที่ไม่ซ้ำกับบทฝึกของวันนี้ ไม่มีเฉลยระหว่างทำ สรุปคะแนนตอนจบ</p>
            <p className={TEXT}>ผ่านเมื่อตอบถูกอย่างน้อย 7 จาก 8 ข้อ ผ่าน 2 ครั้งในคนละวันถือว่าแก้จุดอ่อนนี้ได้แล้ว</p>
            <p className={TEXT}>ก่อนฝึก: ผิด {percentShown(before)}% ในบทเรียน 14 วันล่าสุด</p>
          </>
        ) : (
          <>
            <p className={TEXT}>{explanationTh(angle)}</p>
            <p className={TEXT}>{items.length} ข้อ เรียงจากง่ายไปยาก คำตอบที่ถูกขึ้นทันทีหลังตอบแต่ละข้อ</p>
          </>
        )}
      </StatusScreen>
    );
  }

  return (
    <>
      <UnsavedGuard sink={view} />
      <DrillPlayer
        mode={mode} items={items} vocab={vocab} sink={sink} meta={meta} label={name}
        end={(answered) =>
          retest ? (
            <RetestEnd tag={meta.weakness} answered={answered} today={meta.date} priorPassOn={priorPassOn} before={before} earlier={earlier} sink={view} />
          ) : (
            <DrillEnd tag={meta.weakness} answered={answered} sink={view} />
          )
        }
      />
    </>
  );
}
