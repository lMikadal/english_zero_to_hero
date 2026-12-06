// The top of /words and /words/[id] (no main navigation, like /bonus): the title and one way back.
import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";

export const WORDS_SHELL = "mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6";

export function WordsHeader({ title, backHref, backLabel, back, onBack }: { title: ReactNode; backHref: string; backLabel: string; back: "close" | "arrow"; onBack?: BackHandler }) {
  return (
    <header className="flex items-center justify-between gap-3">
      {back === "arrow" ? <BackLink href={backHref} label={backLabel} icon="arrow" onClick={onBack} /> : null}
      <div className="min-w-0 flex-1">{title}</div>
      {back === "close" ? <BackLink href={backHref} label={backLabel} icon="close" onClick={onBack} /> : null}
    </header>
  );
}

type BackHandler = (e: MouseEvent<HTMLAnchorElement>) => void;

function BackLink({ href, label, icon, onClick }: { href: string; label: string; icon: "close" | "arrow"; onClick?: BackHandler }) {
  return (
    <Link href={href} aria-label={label} onClick={onClick} className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full border border-line text-muted">
      <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {icon === "close" ? <path d="m5 5 10 10M15 5 5 15" /> : <path d="M12.5 4.5 7 10l5.5 5.5" />}
      </svg>
    </Link>
  );
}
