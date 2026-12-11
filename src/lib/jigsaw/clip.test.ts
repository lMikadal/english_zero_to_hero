import { describe, expect, it } from "vitest";
import { getJigsawCollection } from "@/lib/content/repo";
import type { JigsawShape } from "@/lib/content/jigsaw-schema";
import { CLIP_PAD, clipShapesToPiece, pieceBounds, pointsOf } from "./clip";
import { parsePath } from "./svg-path";

const inside = (b: { x0: number; y0: number; x1: number; y1: number }) => ([x, y]: [number, number]) => x >= b.x0 - 1e-9 && x <= b.x1 + 1e-9 && y >= b.y0 - 1e-9 && y <= b.y1 + 1e-9;

describe("pieceBounds", () => {
  it("a corner piece with no knob going out: its cell plus the stroke pad, inside the board", () => {
    // piece 0's right and bottom edges may carry a knob going OUT (into pieces 1 and 3) or a blank going in; the box covers both
    const b = pieceBounds(0);
    expect(b.x0).toBe(0);
    expect(b.y0).toBe(0);
    expect(b.x1).toBeGreaterThanOrEqual(100 + CLIP_PAD);
    expect(b.x1).toBeLessThanOrEqual(100 + 28 + CLIP_PAD);
  });
  it("the middle piece stays well away from the far side of its neighbours", () => {
    const b = pieceBounds(4);
    expect(b.x0).toBeGreaterThanOrEqual(100 - 28 - CLIP_PAD);
    expect(b.x1).toBeLessThanOrEqual(200 + 28 + CLIP_PAD);
    expect(b.y0).toBeGreaterThanOrEqual(100 - 28 - CLIP_PAD);
    expect(b.y1).toBeLessThanOrEqual(200 + 28 + CLIP_PAD);
  });
});

describe("clipShapesToPiece", () => {
  const line: JigsawShape = { d: "M 0 150 L 300 150", stroke: "fg", fill: "none", width: 4 };
  const square0: JigsawShape = { d: "M 10 10 H 60 V 60 H 10 Z", stroke: "fg", fill: "hint-soft", width: 3 };

  it("cuts a stroke at the piece's box", () => {
    const [out] = clipShapesToPiece([line], 4);
    const b = pieceBounds(4);
    expect(out).toMatchObject({ stroke: "fg", fill: "none", width: 4 });
    const xs = pointsOf(out.d).map((p) => p[0]);
    expect(Math.min(...xs)).toBeCloseTo(b.x0);
    expect(Math.max(...xs)).toBeCloseTo(b.x1);
  });

  it("drops a shape that lies wholly in another piece", () => {
    expect(clipShapesToPiece([square0], 8)).toEqual([]);
  });

  it("splits a filled and stroked shape into a fill-only and a stroke-only shape, in that order", () => {
    const out = clipShapesToPiece([square0], 0);
    expect(out.map((s) => [s.fill, s.stroke])).toEqual([["hint-soft", "none"], ["none", "fg"]]);
  });

  it("gives paths in the safe grammar, inside the viewBox", () => {
    for (const s of clipShapesToPiece([line, square0], 0)) expect(parsePath(s.d).ok, s.d).toBe(true);
  });

  it.each(getJigsawCollection().map((p) => [p.n, p] as const))("picture %i: every piece's output stays inside that piece's box", (_n, picture) => {
    for (let piece = 0; piece < 9; piece++) {
      const out = clipShapesToPiece(picture.shapes, piece);
      expect(out.length, `piece ${piece} shows some drawing`).toBeGreaterThan(0);
      for (const s of out) {
        expect(parsePath(s.d).ok, s.d).toBe(true);
        expect(pointsOf(s.d).every(inside(pieceBounds(piece))), `piece ${piece}: ${s.d}`).toBe(true);
      }
    }
  });
});
