"use client";
// /bonus: the short learn step of a batch of bonus words (docs/VOCABULARY.md 8). One word per screen (word, IPA, listen,
// Thai, one example); the last button saves the whole batch through the offline queue (POST /api/bonus/learn), which
// creates the words' review cards. Time and ids come in as props.
import Link from "next/link";
import { useState } from "react";
import { AudioFallback, PlayButtons, useExerciseAudio } from "@/components/audio/AudioControls";
import { UnsavedNote } from "@/components/player/UnsavedNote";
import { buttonClass } from "@/components/ui/button-styles";
import type { BonusLevel } from "@/lib/bonus/config";
import type { BonusLearnWord, LearnBonusRequest, LearnBonusResponse } from "@/lib/bonus/contract";
import { posLabelTh } from "@/lib/content/pos-label";
import type { CompleteResult } from "@/lib/offline/sink";

export type BonusSink = { learnBonus(r: LearnBonusRequest): Promise<CompleteResult<LearnBonusResponse>> };
type Saved = CompleteResult<LearnBonusResponse> | { status: "error" } | { status: "saving" };

const SHELL = "mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6";

function Listen({ word }: { word: string }) {
  const audio = useExerciseAudio(word);
  return (
    <div className="flex flex-col items-center gap-2">
      <PlayButtons audio={audio} text={word} />
      <AudioFallback audio={audio} />
    </div>
  );
}

function Header({ title, step }: { title: string; step?: string }) {
  return (
    <header className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold">{title}</h1>
        {step && <p className="text-sm text-muted">{step}</p>}
      </div>
      <Link href="/practice" aria-label="ออก กลับไปหน้าฝึกเพิ่ม" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line text-muted">
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="m5 5 10 10M15 5 5 15" />
        </svg>
      </Link>
    </header>
  );
}

const back = <Link href="/practice" className={buttonClass("secondary")}>กลับไปหน้าฝึกเพิ่ม</Link>;

/** `pendingSave`: a bonus batch is still waiting in the offline queue; its words would be offered again, so they are not shown. */
export function BonusLearn({ level, words, sink, now, newId, pendingSave = false }: { level: BonusLevel | null; words: BonusLearnWord[]; sink: BonusSink; now: () => Date; newId: () => string; pendingSave?: boolean }) {
  const [index, setIndex] = useState(0);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [request, setRequest] = useState<LearnBonusRequest | null>(null);

  if (pendingSave && saved === null) {
    return (
      <main className={SHELL}>
        <Header title="ชุดคำเสริม" />
        <p className="rounded-xl border border-hint/40 bg-hint-soft p-3.5 text-sm text-hint-fg">จะบันทึกเมื่อออนไลน์</p>
        <p className="text-[15px]">คำชุดที่เรียนไปแล้วยังรอส่ง ส่งได้แล้วจึงเรียนชุดถัดไปได้</p>
        <UnsavedNote />
        <div className="mt-auto flex flex-col gap-2.5">{back}</div>
      </main>
    );
  }

  if (level === null || words.length === 0) {
    return (
      <main className={SHELL}>
        <Header title="ชุดคำเสริม" />
        <p className="text-base">ตอนนี้ไม่มีคำใหม่ให้เรียน</p>
        <div className="mt-auto flex flex-col gap-2.5">{back}</div>
      </main>
    );
  }

  const send = async (r: LearnBonusRequest) => {
    setSaved({ status: "saving" });
    try {
      setSaved(await sink.learnBonus(r));
    } catch {
      setSaved({ status: "error" });
    }
  };
  const finish = () => {
    // one request id per batch: a retry resends the same request (the queue and the server both make it a no-op)
    const r = request ?? { id: newId(), level, vocabIds: words.map((w) => w.vocabId), learnedAt: now().toISOString() };
    setRequest(r);
    void send(r);
  };

  if (saved !== null) {
    const done = saved.status === "done" ? saved.response : null;
    return (
      <main className={SHELL}>
        <h1 className="pt-10 text-2xl font-bold leading-[1.4]">{`เรียนคำใหม่ ${words.length} คำแล้ว`}</h1>
        {done && <p className="text-[15px]">{`ชุด ${done.level} เรียนแล้ว ${done.learned} / ${done.total} คำ · คำเหล่านี้จะเข้าคิวทวนคำศัพท์ตั้งแต่พรุ่งนี้`}</p>}
        {saved.status === "saving" && <p className="text-sm text-muted">กำลังบันทึก…</p>}
        {saved.status === "queued" && <p className="rounded-xl border border-hint/40 bg-hint-soft p-3.5 text-sm text-hint-fg">จะบันทึกเมื่อออนไลน์</p>}
        {saved.status === "rejected" && (
          <p role="alert" className="rounded-xl border border-bad/40 bg-bad-soft p-3.5 text-sm text-bad-fg">
            {saved.code === 409 ? "ชุดนี้ยังไม่เปิด จึงบันทึกคำไม่ได้" : "บันทึกไม่สำเร็จ คำชุดนี้จึงยังไม่เข้าคิวทวน"}
          </p>
        )}
        {saved.status === "error" && (
          <div role="alert" className="flex flex-col gap-3 rounded-xl border border-bad/40 bg-bad-soft p-3.5 text-sm text-bad-fg">
            <p>บันทึกไม่สำเร็จ ลองอีกครั้งได้</p>
            <button type="button" onClick={() => request && void send(request)} className={buttonClass("quiet")}>ลองอีกครั้ง</button>
          </div>
        )}
        <UnsavedNote />
        <div className="mt-auto flex flex-col gap-2.5 pt-3">{back}</div>
      </main>
    );
  }

  const w = words[index];
  const last = index === words.length - 1;
  return (
    <main className={SHELL}>
      <Header title={`ชุดคำเสริม ${level}`} step={`คำที่ ${index + 1} / ${words.length}`} />
      <div key={w.vocabId} className="flex flex-col items-center gap-3 rounded-[20px] border border-line bg-card px-5 py-8 text-center">
        <p lang="en" className="break-words text-[34px] font-bold leading-[1.4]">{w.word}</p>
        {w.pos && <p className="text-sm text-muted">{posLabelTh(w.pos)}</p>}
        {w.ipa && <p lang="en-fonipa" className="text-lg text-muted">{w.ipa}</p>}
        <Listen word={w.word} />
        <hr className="my-1 w-full border-line" />
        <p className="break-words text-2xl font-bold leading-[1.4]">{w.th}</p>
        {w.example && (
          <div className="flex flex-col items-center gap-0.5">
            <p lang="en" className="text-[15px]">{w.example.en}</p>
            <p className="text-sm text-muted">{w.example.th}</p>
          </div>
        )}
      </div>
      <div className="mt-auto flex flex-col gap-2.5 pt-3">
        {last ? (
          <button type="button" onClick={finish} className={buttonClass("primary")}>เรียนครบแล้ว บันทึก</button>
        ) : (
          <button type="button" onClick={() => setIndex(index + 1)} className={buttonClass("primary")}>ถัดไป</button>
        )}
      </div>
    </main>
  );
}
