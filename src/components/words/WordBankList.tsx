"use client";
// /words: the filters and the list. The whole bank (~2,900 compact rows) comes in as props and is filtered here, so a
// filter change costs no request; the list renders a page at a time. The filters are mirrored into the URL with
// history.replaceState (no navigation: the server would send the whole bank again) so a view can be linked and reloaded.
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/button-styles";
import { posLabelTh } from "@/lib/content/pos-label";
import { TOPICS } from "@/lib/content/schema";
import { OUTSIDE_LEVEL, STATUS_LABEL_TH, WORD_BANK_STATUSES, levelLabel, type WordBankEntry, type WordBankStatus } from "@/lib/words/bank";
import { filterWords, filtersFromSearch, filtersQuery, parseWordFilters, type WordFilters } from "@/lib/words/filters";
import { rememberWordsQuery } from "./last-query";
import { TOPIC_LABEL_TH } from "@/lib/words/topics";

export const WORDS_PAGE_SIZE = 50;

const FIELD = "min-h-11 w-full rounded-xl border border-control bg-card px-3 text-base text-fg";

const STATUS_TONE: Record<WordBankStatus, string> = {
  not_started: "bg-surface text-muted",
  learning: "bg-hint-soft text-hint-fg",
  known: "bg-good-soft text-good-fg",
};

export function StatusMark({ status }: { status: WordBankStatus }) {
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-sm font-semibold ${STATUS_TONE[status]}`}>{STATUS_LABEL_TH[status]}</span>;
}

export function LevelBadge({ list, level }: Pick<WordBankEntry, "list" | "level">) {
  return (
    <span className="shrink-0 rounded-full border border-line px-1.5 py-0.5 text-sm font-semibold text-muted">
      {list === "none" ? "นอก Oxford" : level}
    </span>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange(v: string): void; options: readonly (readonly [string, string])[] }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm text-muted">
      {label}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={FIELD}>
        <option value="">ทั้งหมด</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>{text}</option>
        ))}
      </select>
    </label>
  );
}

const TOPIC_OPTIONS = TOPICS.map((t) => [t, TOPIC_LABEL_TH[t]] as const);
const STATUS_OPTIONS = WORD_BANK_STATUSES.map((s) => [s, STATUS_LABEL_TH[s]] as const);

export function WordBankList({ entries, levels, initial }: { entries: readonly WordBankEntry[]; levels: readonly string[]; initial: WordFilters }) {
  // After a browser "back" the page comes from the router cache with the props of its first load, so the URL (kept
  // up to date below) is the truth; on a fresh load both say the same.
  const [filters, setFilters] = useState<WordFilters>(() => (typeof window !== "undefined" && window.location.pathname === "/words" ? filtersFromSearch(window.location.search) : initial));
  const [shown, setShown] = useState(WORDS_PAGE_SIZE);
  // Written in the handler, not in an effect: an effect here was seen (real browser, dev build) to put /words back
  // in the address bar after the learner had opened a word, so the address and the page shown disagreed.
  const update = (patch: Partial<WordFilters>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    setShown(WORDS_PAGE_SIZE);
    const query = filtersQuery(next);
    try {
      window.history.replaceState(null, "", `/words${query}`);
    } catch {
      // Safari refuses more than ~100 history writes in 30 s (fast typing in the search box): the list still filters
    }
    rememberWordsQuery(query);
  };
  // The way back from a word returns to this list, also when no filter was touched (storage only, never the address).
  const currentQuery = filtersQuery(filters);
  useEffect(() => rememberWordsQuery(currentQuery), [currentQuery]);
  /** A select's value back into a filter value: "" = all; anything unknown is dropped by the same rule as the URL. */
  const pick = (key: "level" | "topic" | "status", value: string) => update({ [key]: parseWordFilters({ [key]: value })[key] });

  const found = filterWords(entries, filters);
  const rest = found.length - shown;
  const levelOptions = levels.map((l) => [l, l === OUTSIDE_LEVEL ? levelLabel(l) : l] as const);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-4">
        <label className="flex flex-col gap-1 text-sm text-muted">
          ค้นหาคำ (อังกฤษหรือไทย)
          <input
            type="search"
            value={filters.q}
            onChange={(e) => update({ q: e.target.value })}
            placeholder="เช่น rice หรือ ข้าว"
            className={`${FIELD} placeholder:text-muted`}
          />
        </label>
        <Select label="หมวด" value={filters.topic ?? ""} onChange={(v) => pick("topic", v)} options={TOPIC_OPTIONS} />
        <div className="grid grid-cols-2 gap-2">
          <Select label="ระดับ" value={filters.level ?? ""} onChange={(v) => pick("level", v)} options={levelOptions} />
          <Select label="สถานะ" value={filters.status ?? ""} onChange={(v) => pick("status", v)} options={STATUS_OPTIONS} />
        </div>
      </div>
      <p role="status" className="text-sm text-muted">{`พบ ${found.length.toLocaleString("en-US")} คำ`}</p>
      {found.length === 0 ? <p className="text-[15px]">ไม่พบคำที่ตรงกับตัวกรอง</p> : null}
      <ul aria-label="รายการคำ" className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-card">
        {found.slice(0, shown).map((e) => (
          <li key={e.id}>
            <Link href={`/words/${e.id}`} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span lang="en" className="break-words text-base font-semibold">{e.word}</span>
                  {e.pos ? <span className="text-sm text-muted">{posLabelTh(e.pos)}</span> : null}
                </span>
                <span className="block break-words text-sm text-muted">{e.th}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <LevelBadge list={e.list} level={e.level} />
                <StatusMark status={e.status} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {rest > 0 ? (
        <button type="button" onClick={() => setShown((n) => n + WORDS_PAGE_SIZE)} className={buttonClass("secondary")}>
          {`แสดงเพิ่ม (อีก ${Math.min(rest, WORDS_PAGE_SIZE)} คำ)`}
        </button>
      ) : null}
    </div>
  );
}
