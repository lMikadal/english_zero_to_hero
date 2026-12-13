"use client";

import { useId, useSyncExternalStore } from "react";
import { THEMES, applyTheme, storedTheme, type Theme } from "@/lib/theme/theme";

const LABEL: Record<Theme, string> = { light: "สว่าง", dark: "มืด", system: "ตามเครื่อง" };

// The cookie is the source of truth: the checked option is read from it on every render, and re-read when a choice is
// made here or the browser shows the page again from its back/forward cache (a router-restored page renders afresh).
const choiceListeners = new Set<() => void>();
function subscribe(onChange: () => void): () => void {
  const onPageShow = (e: PageTransitionEvent) => {
    if (e.persisted) onChange();
  };
  choiceListeners.add(onChange);
  window.addEventListener("pageshow", onPageShow);
  return () => {
    choiceListeners.delete(onChange);
    window.removeEventListener("pageshow", onPageShow);
  };
}
const noStoredThemeOnServer = () => null;

/** Three-way theme choice. Applies at once (<html data-theme>) and remembers it per device in a cookie. */
export function ThemePicker({ initial }: { initial: Theme }) {
  const labelId = useId();
  const theme = useSyncExternalStore(subscribe, storedTheme, noStoredThemeOnServer) ?? initial;
  const choose = (t: Theme) => {
    applyTheme(t);
    for (const cb of [...choiceListeners]) cb();
  };
  return (
    <div className="min-w-0">
      <p id={labelId} className="mb-2 text-base text-muted">ธีม</p>
      <div role="radiogroup" aria-labelledby={labelId} className="grid grid-cols-3 gap-1 rounded-[20px] border border-line bg-surface p-1">
        {THEMES.map((t) => (
          <label
            key={t}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-2 text-center text-base font-medium has-[:checked]:bg-accent has-[:checked]:text-on-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
          >
            <input type="radio" name="theme" value={t} checked={theme === t} onChange={() => choose(t)} className="sr-only" />
            {LABEL[t]}
          </label>
        ))}
      </div>
    </div>
  );
}
