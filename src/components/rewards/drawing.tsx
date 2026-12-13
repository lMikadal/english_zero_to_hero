// Drawing a word picture: colours are token NAMES from the picture file, painted with the theme's CSS variables, so a
// picture follows light and dark. No title, no description: before a picture is solved any description gives the answer away.
import type { PictureToken } from "@/lib/content/jigsaw-schema";
import { VIEWBOX } from "@/lib/jigsaw/svg-path";
import type { DrawnShape } from "@/lib/rewards/view";

export const paint = (token: PictureToken): string => (token === "none" ? "none" : `var(--${token})`);

export function Shapes({ shapes }: { shapes: readonly DrawnShape[] }) {
  return (
    <>
      {shapes.map((s, i) => (
        <path key={i} d={s.d} fill={paint(s.fill)} stroke={paint(s.stroke)} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </>
  );
}

/** A whole (solved) picture, hidden from screen readers: the word is written next to it. */
export function WholePicture({ shapes, className, reveal = false }: { shapes: readonly DrawnShape[]; className?: string; reveal?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`} className={className}>
      <g className={reveal ? "jigsaw-reveal" : undefined}>
        <Shapes shapes={shapes} />
      </g>
    </svg>
  );
}
