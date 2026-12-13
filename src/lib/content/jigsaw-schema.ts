// Zod schema for the word pictures content/jigsaw/NNN-<word>.json (docs/CONTENT_SCHEMA.md "ภาพจิ๊กซอว์").
// Client-safe: only zod, the rewards constants and the path grammar. One cartoon picture per vocabulary word, drawn on the
// 300x300 viewBox; colours are token NAMES of src/app/globals.css, never raw colours, so a picture follows the theme.
// The answer (word, accept, meaningTh) lives in the same file: only the server reads it (src/lib/server/jigsaw-view.ts).
import { z } from "zod";
import { MAX_PICTURES } from "@/lib/rewards/config";
import { VIEWBOX, parsePath, samplePath } from "@/lib/jigsaw/svg-path";

/**
 * The colours a picture may use: neutral and calm tokens that exist in the light theme and both dark blocks
 * (jigsaw-schema.test.ts checks globals.css). Green and red feedback tokens (good*, bad*) stay out on purpose: in this app
 * they mean correct and wrong only (.claude/skills/ezh-ui). A tree, a frog or an apple still needs green or red, so the
 * pic-* tokens exist ONLY for pictures (decided 2026-12-13): a leaf green and a tomato red, another hue than the mint
 * good and the pink-red bad, not Tailwind utilities, named nowhere else in src/ (src/lib/theme/picture-colours.test.ts).
 * `on-accent`, `ring` and `control` are UI roles, not drawing colours.
 */
export const PICTURE_TOKENS = [
  "none", "fg", "muted", "line", "accent", "hint", "hint-soft", "surface", "card",
  "pic-green", "pic-green-soft", "pic-red", "pic-red-soft",
] as const;
export type PictureToken = (typeof PICTURE_TOKENS)[number];

export const JIGSAW_SHAPE_LIMITS = { maxShapes: 120, minWidth: 0.5, maxWidth: 12 } as const;
const MEANING_MAX = 40;
const WORD_MAX = 30;
const ACCEPT_MAX = 5;
/** A word or short phrase in lower-case letters, single spaces or hyphens between parts (ice cream, t-shirt). */
export const PICTURE_WORD_PATTERN = /^[a-z]+(?:[ -][a-z]+)*$/;
/** The file name part of a word: spaces become hyphens ("ice cream" -> 001-ice-cream.json). */
export const pictureWordSlug = (word: string): string => word.replace(/ /g, "-");

const token = z.enum(PICTURE_TOKENS, { error: `a colour must be one of the token names ${PICTURE_TOKENS.join(", ")} (no raw colours)` });

const pathString = z.string().superRefine((d, ctx) => {
  const r = parsePath(d);
  if (!r.ok) ctx.addIssue({ code: "custom", message: r.error });
});

export const jigsawShapeSchema = z
  .strictObject({
    /** An SVG path in the safe grammar of src/lib/jigsaw/svg-path.ts (absolute commands, numbers, inside the viewBox). */
    d: pathString,
    stroke: token,
    fill: token,
    /** Stroke width in viewBox units (drawn with round caps and joins). */
    width: z.number().min(JIGSAW_SHAPE_LIMITS.minWidth).max(JIGSAW_SHAPE_LIMITS.maxWidth),
  })
  .refine((s) => s.stroke !== "none" || s.fill !== "none", { message: "a shape with stroke and fill both \"none\" draws nothing", path: ["stroke"] });

const CELL = VIEWBOX / 3;

/**
 * The cells of the 3x3 grid (= piece numbers 0..8, row by row) that no VISIBLE shape's outline reaches. A cheap sampling
 * check of outlines (samplePath), not exact geometry. Skipped: unparseable paths, zero-length paths (every sample on one
 * point), and shapes that paint nothing (no fill and no stroke, or a zero width). Not yet skipped: a stroke-only shape in
 * the board's own background colour, because the screen that sets that background does not exist yet (decide it there).
 */
export function uncoveredCells(shapes: readonly { d: string; stroke?: PictureToken; fill?: PictureToken; width?: number }[]): number[] {
  const hit = new Set<number>();
  for (const { d, stroke = "fg", fill = "none", width = 1 } of shapes) {
    const strokes = stroke !== "none" && width > 0;
    if (!strokes && fill === "none") continue;
    const r = parsePath(d);
    if (!r.ok) continue;
    const points = samplePath(r.commands);
    if (points.every(([x, y]) => x === points[0][0] && y === points[0][1])) continue;
    for (const [x, y] of points) {
      const col = Math.min(Math.floor(x / CELL), 2), row = Math.min(Math.floor(y / CELL), 2);
      if (col >= 0 && row >= 0) hit.add(row * 3 + col);
    }
  }
  return Array.from({ length: 9 }, (_, i) => i).filter((i) => !hit.has(i));
}

const word = z.string().max(WORD_MAX).regex(PICTURE_WORD_PATTERN, { message: "lower-case letters, with single spaces or hyphens between parts" });

export const jigsawPictureSchema = z
  .strictObject({
    /** The order in the collection: 1, 2, 3 ... with no gaps (a collection rule, src/lib/content/jigsaw-collection.ts). */
    n: z.number().int().min(1).max(MAX_PICTURES),
    /** The English answer, lower case; also the file name. */
    word,
    /** Other answers that are right too: a plural, the UK/US spelling, or another word for the SAME thing (bicycle for bike; owner, 2026-12-13). Not a broader word (bag for backpack). Never the word itself, no repeats. */
    accept: z
      .array(word)
      .min(1)
      .max(ACCEPT_MAX)
      .refine((a) => new Set(a).size === a.length, { message: "accept has the same spelling twice" })
      .optional(),
    /** The Thai meaning shown after a right guess. */
    meaningTh: z.string().trim().min(1).max(MEANING_MAX),
    /** The lesson day that teaches the word as a new word (rule jigsaw-lesson checks it against that lesson's vocab). */
    fromDay: z.number().int().min(1).max(365),
    shapes: z.array(jigsawShapeSchema).min(1).max(JIGSAW_SHAPE_LIMITS.maxShapes),
  })
  .refine((p) => !p.accept?.includes(p.word), { message: "accept must not repeat the word itself", path: ["accept"] })
  .superRefine((p, ctx) => {
    const empty = uncoveredCells(p.shapes);
    if (empty.length) {
      ctx.addIssue({ code: "custom", path: ["shapes"], message: `every piece must show some drawing; nothing reaches ${empty.map((i) => `piece ${i}`).join(", ")} (pieces 0..8 are the 3x3 cells, row by row)` });
    }
  });

export type JigsawShape = z.infer<typeof jigsawShapeSchema>;
export type JigsawPicture = z.infer<typeof jigsawPictureSchema>;
