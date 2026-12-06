// /words/[id]: everything the bank knows about one word, and where the learner stands with it.
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { thaiDate } from "@/components/player/LessonSummary";
import { posLabelTh } from "@/lib/content/pos-label";
import { OUTSIDE_LEVEL, levelLabel } from "@/lib/words/bank";
import { shownForms } from "@/lib/words/forms";
import type { WordDetail } from "@/lib/words/server";
import { topicLabel } from "@/lib/words/topics";
import { StatusMark } from "./WordBankList";
import { WordListen } from "./WordListen";
import { WORDS_SHELL, WordsHeader } from "./WordsHeader";

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5 rounded-2xl border border-line bg-card p-4">
      <h2 id={id} className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-[15px] text-muted">{label}</dt>
      <dd className="m-0 min-w-0 break-words text-right text-[15px] font-semibold">{children}</dd>
    </div>
  );
}

/** `canOpenDay`: the learner may open the lesson that teaches the word (the day page's own lock rule). */
export function WordDetailView({ word: w, canOpenDay }: { word: WordDetail; canOpenDay: boolean }) {
  const forms = shownForms(w.forms);
  const origin = w.origin;
  return (
    <main className={WORDS_SHELL}>
      <WordsHeader title={null} backHref="/words" backLabel="กลับไปคลังคำ" back="arrow" />
      <div className="flex flex-col items-center gap-3 rounded-[20px] border border-line bg-card px-5 py-7 text-center">
        <h1 lang="en" className="break-words text-[34px] font-bold leading-snug">{w.word}</h1>
        <p className="text-sm text-muted">{posLabelTh(w.pos)}</p>
        <dl className="flex flex-wrap justify-center gap-x-4 gap-y-1">
          {(["us", "uk"] as const).map((accent) => (
            <div key={accent} className="flex items-baseline gap-1.5">
              <dt className="text-xs font-semibold text-muted">{accent.toUpperCase()}</dt>
              <dd lang="en-fonipa" className="m-0 text-lg text-muted">{w.ipa[accent]}</dd>
            </div>
          ))}
        </dl>
        <WordListen word={w.word} />
        <hr className="my-1 w-full border-line" />
        <p className="break-words text-2xl font-bold leading-snug">{w.th}</p>
      </div>

      <section aria-label="ข้อมูลคำ" className="rounded-2xl border border-line bg-card p-4">
        <dl className="flex flex-col gap-2">
          <Row label="ระดับ">{w.list === "none" ? `${levelLabel(OUTSIDE_LEVEL)} (หลักสูตรประเมินว่า ${w.level})` : w.level}</Row>
          <Row label="สถานะ"><StatusMark status={w.status} /></Row>
          {w.nextReview ? <Row label="ทวนครั้งถัดไป">{w.nextReview.dueNow ? "ถึงกำหนดทวนแล้ว" : thaiDate(w.nextReview.date)}</Row> : null}
          <Row label="หมวด">{w.topics.map(topicLabel).join(", ")}</Row>
          {origin.kind === "bonus" ? (
            <Row label="มาจาก">{`ชุดคำเสริม ${origin.level}`}</Row>
          ) : origin.day !== null ? (
            <Row label="สอนใน">
              {canOpenDay ? (
                <Link href={`/day/${origin.day}`} className="inline-flex min-h-11 items-center text-accent underline underline-offset-4">{`บทเรียนวันที่ ${origin.day}`}</Link>
              ) : (
                `บทเรียนวันที่ ${origin.day} (ยังไม่ปลดล็อก)`
              )}
            </Row>
          ) : null}
        </dl>
      </section>

      <Section title="ตัวอย่างประโยค">
        <ul className="flex flex-col gap-2.5">
          {w.examples.map((e) => (
            <li key={e.en} className="flex flex-col gap-0.5">
              <span lang="en" className="text-[15px]">{e.en}</span>
              <span className="text-sm text-muted">{e.th}</span>
            </li>
          ))}
        </ul>
      </Section>

      {w.collocations.length > 0 ? (
        <Section title="คำที่มักใช้คู่กัน">
          <ul className="flex flex-wrap gap-2">
            {w.collocations.map((c) => (
              <li key={c} lang="en" className="rounded-full bg-surface px-3 py-1 text-[15px]">{c}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      {forms.length > 0 ? (
        <Section title="รูปคำ">
          <dl className="flex flex-col gap-2">
            {forms.map((f) => (
              <Row key={f.key} label={f.label}>{f.en ? <span lang="en">{f.value}</span> : f.value}</Row>
            ))}
          </dl>
        </Section>
      ) : null}
    </main>
  );
}
