"use client";
import { useId, type ReactNode } from "react";

/** One labelled row of choices (a radio group), the look of the theme picker. `children` goes under it (a note, a status). */
export function SegmentedChoice<T extends string>({ label, name, options, value, onChange, disabled = false, children }: {
  label: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
  /** while a choice is being saved */
  disabled?: boolean;
  children?: ReactNode;
}) {
  const labelId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p id={labelId} className="text-base text-muted">{label}</p>
      <div role="radiogroup" aria-labelledby={labelId} className="grid gap-1 rounded-[20px] border border-line bg-surface p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <label
            key={o.value}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-2 text-center text-base font-medium has-[:checked]:bg-accent has-[:checked]:text-on-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} disabled={disabled} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
      {children}
    </div>
  );
}
