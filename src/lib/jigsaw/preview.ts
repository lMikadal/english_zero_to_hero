// Static SVG previews of a jigsaw picture, to judge it by eye without the app (scripts/jigsaw-preview.ts).
// Pure string building. Colours come in as a token -> value map read from src/app/globals.css at run time, so no colour
// value is written here; the app's own renderer will use the CSS variables instead.
import { pictureWordSlug, type JigsawPicture } from "@/lib/content/jigsaw-schema";
import { PIECE_PATHS } from "./mask";
import { VIEWBOX } from "./svg-path";

export type TokenColors = Record<string, string>;

/** Token name -> value of the dark theme block (`:root[data-theme="dark"]`) of globals.css. */
export function darkThemeColors(css: string): TokenColors {
  const block = /:root\[data-theme="dark"\]\s*\{([^}]*)\}/.exec(css)?.[1];
  if (!block) throw new Error('globals.css has no :root[data-theme="dark"] block');
  return Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function paint(token: string, colors: TokenColors): string {
  if (token === "none") return "none";
  const value = colors[token];
  if (value === undefined) throw new Error(`no colour for the token "${token}" (is it in the dark block of globals.css?)`);
  return esc(value);
}

function shapes(picture: JigsawPicture, colors: TokenColors): string {
  return picture.shapes
    .map((s) => `<path d="${esc(s.d)}" stroke="${paint(s.stroke, colors)}" fill="${paint(s.fill, colors)}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join("\n  ");
}

function svg(picture: JigsawPicture, colors: TokenColors, body: string): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEWBOX} ${VIEWBOX}" width="600" height="600">`,
    `  <title>${esc(`picture ${picture.n}: ${picture.word} / ${picture.meaningTh} (day ${picture.fromDay})`)}</title>`,
    `  <rect x="0" y="0" width="${VIEWBOX}" height="${VIEWBOX}" fill="${paint("card", colors)}"/>`,
    `  ${body}`,
    "</svg>",
    "",
  ].join("\n");
}

/** The preview file name of a picture: its content file name without .json (NNN-word). */
export const previewName = (picture: Pick<JigsawPicture, "n" | "word">): string => `${String(picture.n).padStart(3, "0")}-${pictureWordSlug(picture.word)}`;

/** The picture alone, on the card colour. */
export function pictureSvg(picture: JigsawPicture, colors: TokenColors): string {
  return svg(picture, colors, shapes(picture, colors));
}

/** The picture with the nine piece outlines (src/lib/jigsaw/mask.ts) drawn over it, and each piece's number. */
export function piecesSvg(picture: JigsawPicture, colors: TokenColors): string {
  const outlines = PIECE_PATHS.map((d) => `<path d="${d}" stroke="${paint("muted", colors)}" fill="none" stroke-width="1" stroke-dasharray="4 3"/>`).join("\n  ");
  const numbers = PIECE_PATHS.map((_, i) => `<text x="${(i % 3) * 100 + 8}" y="${Math.floor(i / 3) * 100 + 16}" font-size="11" font-family="sans-serif" fill="${paint("muted", colors)}">${i}</text>`).join("\n  ");
  return svg(picture, colors, `${shapes(picture, colors)}\n  ${outlines}\n  ${numbers}`);
}
