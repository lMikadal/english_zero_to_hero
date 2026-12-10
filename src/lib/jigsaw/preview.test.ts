// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PICTURE_TOKENS, type JigsawPicture } from "@/lib/content/jigsaw-schema";
import { PIECE_PATHS } from "./mask";
import { darkThemeColors, piecesSvg, pictureSvg, previewName } from "./preview";

const picture: JigsawPicture = {
  n: 1, word: "cat", meaningTh: "แมว & <ตัว>", fromDay: 1,
  shapes: [
    { d: "M 10 10 H 290 V 290 H 10 Z", stroke: "fg", fill: "hint-soft", width: 3 },
    { d: "M 150 10 V 290", stroke: "accent", fill: "none", width: 2 },
  ],
};
const colors = Object.fromEntries(PICTURE_TOKENS.filter((t) => t !== "none").map((t) => [t, `C-${t}`]));

describe("darkThemeColors", () => {
  it("reads every picture token's dark value from globals.css", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    const c = darkThemeColors(css);
    for (const t of PICTURE_TOKENS.filter((t) => t !== "none")) expect(c[t], t).toMatch(/^#[0-9a-f]{6}$/i);
  });
  it("throws when the dark block is missing", () => {
    expect(() => darkThemeColors(":root { --fg: x; }")).toThrow();
  });
});

describe("pictureSvg", () => {
  it("draws each shape with the token's colour, round ends, on the card colour, in a 300 viewBox", () => {
    const svg = pictureSvg(picture, colors);
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 300 300"/);
    expect(svg).toContain('<path d="M 10 10 H 290 V 290 H 10 Z" stroke="C-fg" fill="C-hint-soft" stroke-width="3"');
    expect(svg).toContain('stroke="C-accent" fill="none"');
    expect(svg).toContain('stroke-linecap="round"');
    expect(svg).toContain('fill="C-card"');
    expect(svg).toContain("<title>picture 1: cat / แมว &amp; &lt;ตัว&gt; (day 1)</title>");
  });

  it("throws on a token it has no colour for (never draws it as nothing)", () => {
    const noAccent = Object.fromEntries(Object.entries(colors).filter(([t]) => t !== "accent"));
    expect(() => pictureSvg(picture, noAccent)).toThrow(/accent/);
  });
});

describe("piecesSvg", () => {
  it("draws the picture and the nine piece outlines over it", () => {
    const svg = piecesSvg(picture, colors);
    for (const d of PIECE_PATHS) expect(svg).toContain(`d="${d}"`);
    expect(svg).toContain('stroke="C-fg" fill="C-hint-soft"');
  });
});

describe("previewName", () => {
  it("is the content file name without .json (NNN-word, spaces as hyphens)", () => {
    expect(previewName(picture)).toBe("001-cat");
    expect(previewName({ ...picture, n: 12, word: "ice cream" })).toBe("012-ice-cream");
  });
});
