"use client";
// Client boundary of /weak-points/drill and /weak-points/retest: the sink is created here (functions cannot cross from a server
// component). The screen (intro, then the player and its end screen) is state read once at mount; nothing is written to the
// address bar.
import Link from "next/link";
import { useEffect, useState } from "react";
import type { VocabLookup } from "@/components/exercises/types";
import { useExerciseAudio } from "@/components/audio/AudioControls";
import { UnsavedGuard } from "@/components/player/UnsavedNote";
import { buttonClass } from "@/components/ui/button-styles";
import { StatusScreen } from "@/components/ui/StatusScreen";
import { percentShown } from "@/components/checkpoint/view";
import type { DrillMeta } from "@/lib/attempts/contract";
import type { SessionProgress } from "@/lib/drills/session";
import type { DrillItem, DrillMode } from "@/lib/drills/types";
import { getSyncSink, type AttemptOutcome, type HttpSink } from "@/lib/offline/http-sink";
import type { SyncSink } from "@/lib/offline/sink";
import type { WeakPointLabel } from "@/lib/progress/labels";
import type { Angle } from "@/lib/progress/weakness";
import { DrillEnd, RetestEnd, type EndAnswer } from "./DrillEnd";
import { DrillPlayer, type DrillAnswered } from "./DrillPlayer";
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
  /** A session of this set left midway today: continued, its stored answers counted at the end. */
  resume: SessionProgress | null;
  /** A sound drill: how to make the sound (the drill file's tip), shown under the explanation. */
  explainTh?: string | null;
  /** Tests pass fakes; the page uses the app-wide queue. */
  sink?: SyncSink;
  unsaved?: Pick<HttpSink, "getState" | "subscribe">;
  /** What the server did with each sent attempt (HttpSink.onAttemptResult); returns the unsubscribe function. */
  results?: (cb: (r: AttemptOutcome) => void) => () => void;
};

const TEXT = "text-[15px] leading-relaxed text-muted";

export function DrillApp({ mode, items, vocab, meta, angle, label, before, earlier, priorPassOn, resume, explainTh = null, sink: sinkProp, unsaved, results }: DrillAppProps) {
  const [playing, setPlaying] = useState(false);
  const [sink] = useState<SyncSink>(() => sinkProp ?? getSyncSink());
  const view = unsaved ?? (sinkProp ? undefined : getSyncSink());
  const [feed] = useState(() => results ?? ((cb: (r: AttemptOutcome) => void) => getSyncSink().onAttemptResult(cb)));
  const [outcomes, setOutcomes] = useState<ReadonlyMap<string, AttemptOutcome>>(() => new Map());
  // subscribing to an external source (the queue's answers) is what effects are for; nothing is written to the address bar
  useEffect(() => feed((r) => setOutcomes((m) => new Map(m).set(r.id, r))), [feed]);
  /** Each answer with what the server did with it: stored before this page (resumed), stored now (its score), refused, or still queued. */
  const onScreen = (answered: DrillAnswered[]): EndAnswer[] =>
    answered.map((a) => {
      if (a.attemptId === null) return { score: a.score, state: "stored" };
      const r = outcomes.get(a.attemptId);
      if (!r) return { score: a.score, state: "pending" };
      return r.status === "stored" ? { score: r.score ?? a.score, state: "stored" } : { score: a.score, state: "rejected" };
    });
  const done = resume?.answered.length ?? 0;
  const name = `${label.th}${label.en ? ` ${label.en}` : ""}`;
  const retest = mode === "retest";
  // every item of a sound retest needs English speech: without it no answer can be given and the round never reaches 8
  const speech = useExerciseAudio("Hello");
  const noSpeech = retest && angle === "phoneme" && speech.unavailable;

  if (!playing) {
    return (
      <StatusScreen
        title={<>{retest ? "บททดสอบ" : "บทฝึก"}: {label.th}{label.en ? <>{" "}<span lang="en">{label.en}</span></> : null}</>}
        actions={
          <>
            {noSpeech ? null : (
              <button type="button" onClick={() => setPlaying(true)} className={buttonClass("primary")}>
                {done > 0 ? (retest ? "ทำบททดสอบต่อ" : "ฝึกต่อ") : retest ? "เริ่มทดสอบ" : "เริ่มฝึก"}
              </button>
            )}
            <Link href={WEAK_POINTS_PATH} className={buttonClass("secondary")}>กลับไปหน้าจุดอ่อน</Link>
          </>
        }
      >
        {noSpeech ? <p role="status" className={TEXT}>อุปกรณ์นี้เล่นเสียงภาษาอังกฤษไม่ได้ ทุกข้อของบททดสอบเสียงต้องฟัง จึงทำบททดสอบนี้บนอุปกรณ์นี้ไม่ได้ ลองบนอุปกรณ์หรือเบราว์เซอร์ที่มีเสียงภาษาอังกฤษ</p> : null}
        {done > 0 ? <p className={TEXT}>ทำต่อจากครั้งก่อนของวันนี้: ตอบไปแล้ว {done} จาก {items.length} ข้อ (คำตอบที่บันทึกแล้วนับรวมตอนจบ)</p> : null}
        {retest ? (
          <>
            <p className={TEXT}>{items.length} ข้อที่ไม่ซ้ำกับบทฝึกของวันนี้ ไม่มีเฉลยระหว่างทำ สรุปคะแนนตอนจบ</p>
            <p className={TEXT}>ผ่านเมื่อตอบถูกอย่างน้อย 7 จาก 8 ข้อ ผ่าน 2 ครั้งในคนละวันถือว่าแก้จุดอ่อนนี้ได้แล้ว</p>
            <p className={TEXT}>ก่อนฝึก: ผิด {percentShown(before)}% ในบทเรียน 14 วันล่าสุด</p>
          </>
        ) : (
          <>
            <p className={TEXT}>{explanationTh(angle)}</p>
            {explainTh ? <p className={TEXT}>{explainTh}</p> : null}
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
        mode={mode} items={items} vocab={vocab} sink={sink} meta={meta} label={name} resume={resume}
        end={(answered) =>
          retest ? (
            <RetestEnd tag={meta.weakness} answered={onScreen(answered)} today={meta.date} priorPassOn={priorPassOn} before={before} earlier={earlier} sink={view} />
          ) : (
            <DrillEnd tag={meta.weakness} answered={onScreen(answered)} sink={view} />
          )
        }
      />
    </>
  );
}
