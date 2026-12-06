/**
 * The checklist of a challenge task (free_write / speak_answer with `checklist`): one real checkbox per item, each row a
 * 44px label, and "ทำได้ n / total ข้อ" under them. The parent holds the ticks (they go out with the exercise's one answer)
 * and locks the boxes once it has answered. Never styled right or wrong: it is the learner's own check.
 */
import { MixedText } from "./MixedText";

export function Checklist({
  items, ticks, locked, onTick,
}: { items: readonly { th: string; en?: string }[]; ticks: readonly boolean[]; locked: boolean; onTick(index: number, ticked: boolean): void }) {
  const done = ticks.filter(Boolean).length;
  return (
    <fieldset className="rounded-[14px] border border-line bg-card px-4 py-2">
      <legend className="px-1 text-[13px] font-medium text-muted">ติ๊กข้อที่ทำได้</legend>
      {items.map((item, i) => (
        <label key={i} className="flex min-h-11 items-center gap-3 border-t border-line py-2 first-of-type:border-t-0">
          <input
            type="checkbox" checked={ticks[i] ?? false} disabled={locked} onChange={(e) => onTick(i, e.target.checked)}
            className="size-5 shrink-0 accent-accent"
          />
          <span className="flex min-w-0 flex-col">
            <span className="break-words text-[15px] leading-snug text-fg"><MixedText text={item.th} /></span>
            {item.en ? <span lang="en" className="break-words text-[13px] text-muted">{item.en}</span> : null}
          </span>
        </label>
      ))}
      <p data-testid="checklist-count" className="border-t border-line py-2 text-[13px] font-medium text-muted">
        ทำได้ {done} / {items.length} ข้อ
      </p>
    </fieldset>
  );
}

/** Ticks state helpers shared by the two components. */
export const noTicks = (items: readonly unknown[] | undefined): boolean[] => (items ?? []).map(() => false);
export const setTick = (ticks: boolean[], i: number, v: boolean): boolean[] => ticks.map((t, k) => (k === i ? v : t));
