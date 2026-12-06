import type { ReactNode } from "react";
import { MixedText } from "./MixedText";

const NUMBERED = /^\(\d+\)/;

/**
 * Lines after the first: consecutive "(1) ..." lines become one list, every other line a paragraph. Text is unchanged.
 */
function blocks(lines: string[]): (string | string[])[] {
  const out: (string | string[])[] = [];
  for (const line of lines) {
    const last = out[out.length - 1];
    if (NUMBERED.test(line)) {
      if (Array.isArray(last)) last.push(line);
      else out.push([line]);
    } else out.push(line);
  }
  return out;
}

/**
 * The Thai instruction (and the English one when the lesson has it) at the top of every exercise: 17px bold.
 * A long instruction may have line breaks: the first line stays the (only) heading, the rest is normal-weight text
 * under it, with "(1) ... (2) ..." lines as a list (explicit role="list": Safari VoiceOver drops list semantics when
 * list-style is none). An instruction without a line break renders as before.
 */
export function Instruction({ th, en }: { th: string; en?: string }) {
  const [head, ...rest] = th.split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <header>
      <h3 className="text-[17px] font-bold leading-snug text-fg"><MixedText text={head ?? th} /></h3>
      {en ? (
        <p lang="en" className="mt-0.5 text-[13px] text-muted">
          {en}
        </p>
      ) : null}
      {rest.length > 0 ? (
        <div className="mt-2 flex flex-col gap-2 text-[15px] leading-relaxed text-fg">
          {blocks(rest).map((b, i) =>
            Array.isArray(b) ? (
              <ol key={i} role="list" className="flex flex-col gap-1">
                {b.map((item, j) => <li key={j} className="break-words"><MixedText text={item} /></li>)}
              </ol>
            ) : (
              <p key={i} className="break-words"><MixedText text={b} /></p>
            ),
          )}
        </div>
      ) : null}
    </header>
  );
}

/** A sentence to translate or answer, on a card. Thai prompts are 20px medium; English prompts 20px bold. */
export function Prompt({ children, lang }: { children: ReactNode; lang?: "en" | "th" }) {
  return (
    <p lang={lang} className="whitespace-pre-line break-words rounded-[14px] border border-line bg-card p-4 text-xl font-medium text-fg">
      {children}
    </p>
  );
}
