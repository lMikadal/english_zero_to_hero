// Zod schema for the jigsaw pictures content/jigsaw/week-NN.json (docs/CONTENT_SCHEMA.md "ภาพจิ๊กซอว์").
// Client-safe: only zod, the rewards constants and the path grammar. One picture per course week, drawn as line art on the
// 300x300 viewBox; colours are token NAMES of src/app/globals.css, never raw colours, so a picture follows the theme.
import { z } from "zod";
import { PICTURE_WEEKS } from "@/lib/rewards/config";
import { VIEWBOX, parsePath, samplePath } from "@/lib/jigsaw/svg-path";

/**
 * The colours a picture may use: neutral and calm tokens that exist in the light theme and both dark blocks
 * (jigsaw-schema.test.ts checks globals.css). Green and red (good*, bad*) are left out on purpose: in this app they mean
 * correct and wrong only (.claude/skills/ezh-ui). `on-accent`, `ring` and `control` are UI roles, not drawing colours.
 */
export const PICTURE_TOKENS = ["none", "fg", "muted", "line", "accent", "hint", "hint-soft", "surface", "card"] as const;
export type PictureToken = (typeof PICTURE_TOKENS)[number];

export const JIGSAW_SHAPE_LIMITS = { maxShapes: 120, minWidth: 0.5, maxWidth: 12 } as const;
const TITLE_MAX = 40;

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

/** The cells of the 3x3 grid (= piece numbers 0..8, row by row) that no shape's outline reaches. Unparseable paths are skipped. */
export function uncoveredCells(shapes: readonly { d: string }[]): number[] {
  const hit = new Set<number>();
  for (const { d } of shapes) {
    const r = parsePath(d);
    if (!r.ok) continue;
    for (const [x, y] of samplePath(r.commands)) {
      const col = Math.min(Math.floor(x / CELL), 2), row = Math.min(Math.floor(y / CELL), 2);
      if (col >= 0 && row >= 0) hit.add(row * 3 + col);
    }
  }
  return Array.from({ length: 9 }, (_, i) => i).filter((i) => !hit.has(i));
}

export const jigsawPictureSchema = z
  .strictObject({
    week: z.number().int().min(1).max(PICTURE_WEEKS),
    title: z.strictObject({ en: z.string().trim().min(1).max(TITLE_MAX), th: z.string().trim().min(1).max(TITLE_MAX) }),
    shapes: z.array(jigsawShapeSchema).min(1).max(JIGSAW_SHAPE_LIMITS.maxShapes),
  })
  .superRefine((p, ctx) => {
    const empty = uncoveredCells(p.shapes);
    if (empty.length) {
      ctx.addIssue({ code: "custom", path: ["shapes"], message: `every piece must show some drawing; nothing reaches ${empty.map((i) => `piece ${i}`).join(", ")} (pieces 0..8 are the 3x3 cells, row by row)` });
    }
  });

export type JigsawShape = z.infer<typeof jigsawShapeSchema>;
export type JigsawPicture = z.infer<typeof jigsawPictureSchema>;
