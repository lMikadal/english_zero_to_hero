// App icons drawn in code with next/og (no binary files, no font: the letters "EZ" are plain SVG shapes, so nothing is
// fetched or loaded at build or run time). Every icon is a full-bleed accent square, fully opaque (iOS paints transparent
// pixels black), with the mark in the on-accent colour. The maskable icon shrinks the mark so it stays inside the
// central safe zone (a circle of radius 40%) that Android may crop to.
import { ImageResponse } from "next/og";
import { LIGHT } from "./brand-colors";

export type IconSpec = { size: number; purpose: "any" | "maskable" };

/** Manifest icons (served by src/app/icons/[file]) plus the apple-touch-icon and favicon (file conventions). */
export const ICONS = {
  "icon-192.png": { size: 192, purpose: "any" },
  "icon-512.png": { size: 512, purpose: "any" },
  "maskable-512.png": { size: 512, purpose: "maskable" },
  apple: { size: 180, purpose: "any" },
  favicon: { size: 64, purpose: "any" },
} as const satisfies Record<string, IconSpec>;

export type ManifestIconFile = "icon-192.png" | "icon-512.png" | "maskable-512.png";
export const MANIFEST_ICON_FILES: ManifestIconFile[] = ["icon-192.png", "icon-512.png", "maskable-512.png"];

// "EZ" in a 100 x 56 box, stroke 13. Each letter is ONE polygon: shapes that only touch leave an anti-aliased seam.
const T = 13;
const H = 56;
const M = (H - T) / 2;
const E = [[0, 0], [42, 0], [42, T], [T, T], [T, M], [36, M], [36, M + T], [T, M + T], [T, H - T], [42, H - T], [42, H], [0, H]];
const Z = [[56, 0], [100, 0], [100, T], [75, H - T], [100, H - T], [100, H], [56, H], [56, H - T], [81, T], [56, T]];
const points = (p: number[][]) => p.map(([x, y]) => `${x},${y}`).join(" ");
const MARK = (
  <>
    <polygon points={points(E)} />
    <polygon points={points(Z)} />
  </>
);

/** Width of the mark as a share of the icon: 62% normally; 56% for maskable keeps its corners inside the 40% circle. */
const markWidth = (purpose: IconSpec["purpose"]) => (purpose === "maskable" ? 0.56 : 0.62);

export function renderIcon({ size, purpose }: IconSpec): ImageResponse {
  const w = Math.round(size * markWidth(purpose));
  const h = Math.round((w * H) / 100);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: LIGHT.accent }}>
        <svg width={w} height={h} viewBox={`0 0 100 ${H}`} fill={LIGHT.onAccent}>
          {MARK}
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
