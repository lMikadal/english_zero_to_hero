// /practice: the bonus word decks ("ชุดคำเสริม", docs/VOCABULARY.md 8). Server component: it only shows what the page read.
// `null` = the numbers could not be read: the card is left out (the rest of the page still works).
import Link from "next/link";
import type { BonusOverview } from "@/lib/bonus/server";

export function BonusDecksCard({ overview }: { overview: BonusOverview | null }) {
  if (overview === null) return null;
  const { decks, next } = overview;
  const anyOpen = decks.some((d) => d.unlocked);
  const firstLocked = decks.find((d) => !d.unlocked);
  return (
    <section aria-labelledby="bonus-card-title" className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <div className="min-w-0">
        <h2 id="bonus-card-title" className="text-lg font-semibold">ชุดคำเสริม</h2>
        <p className="break-words text-sm text-muted">คำจาก Oxford 3000 ที่ไม่ได้อยู่ในบทเรียน เรียนแล้วจะเข้าคิวทวนคำศัพท์ตั้งแต่พรุ่งนี้</p>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {decks.map((d) => (
          <li key={d.level} className="flex min-h-11 items-center gap-3 py-2">
            <span className="w-8 shrink-0 font-semibold">{d.level}</span>
            {d.unlocked ? (
              <span className="text-[15px]">{`เรียนแล้ว ${d.learned} / ${d.total}`}</span>
            ) : (
              <span className="flex items-center gap-1.5 text-sm text-muted">
                <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="9" width="12" height="8" rx="1.5" />
                  <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
                </svg>
                {`ล็อกอยู่ · เปิดเมื่อเรียนจบวันที่ ${d.unlockAfterDay}`}
              </span>
            )}
          </li>
        ))}
      </ul>
      {next ? (
        <Link href="/bonus" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-accent px-5 text-[15px] font-medium text-on-accent">
          {`เรียนคำใหม่ ${next.ids.length} คำ (ชุด ${next.level})`}
        </Link>
      ) : (
        <p className="text-sm text-muted">
          {anyOpen ? "เรียนครบทุกชุดที่เปิดแล้ว" : firstLocked ? `ชุด ${firstLocked.level} เปิดเมื่อเรียนจบวันที่ ${firstLocked.unlockAfterDay}` : ""}
        </p>
      )}
    </section>
  );
}
