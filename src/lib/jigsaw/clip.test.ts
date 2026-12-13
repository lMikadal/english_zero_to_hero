import { describe, expect, it } from "vitest";
import { getJigsawCollection } from "@/lib/content/repo";
import type { JigsawShape } from "@/lib/content/jigsaw-schema";
import { CLIP_PAD, clipShapesToPiece, pieceBounds, pointsOf } from "./clip";
import { MAX_PATH_LENGTH, parsePath } from "./svg-path";

/** The cut form: M x,y then L x,y ..., an optional Z, repeated; every number in the viewBox (no content length cap). */
const cutPathOk = (d: string) => /^(M\d+(\.\d)?,\d+(\.\d)?(L\d+(\.\d)?,\d+(\.\d)?)*Z?)+$/.test(d) && parsePath(d, { maxLength: Infinity }).ok;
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
    for (const s of clipShapesToPiece([line, square0], 0)) expect(cutPathOk(s.d), s.d).toBe(true);
  });

  // A cut path is a flattened polyline (each curve sampled into straight segments), so it can be several times longer than
  // the 4000-character cap on a hand-written content path (MAX_PATH_LENGTH): the real pictures give up to ~19k. The cap is
  // for authoring; the cut output only has to be the safe grammar inside the viewBox.
  it("reads the points of a cut path longer than the content cap (no silent empty list)", () => {
    const long = `M0,0${Array.from({ length: MAX_PATH_LENGTH / 8 }, (_, i) => `L${(i % 300) / 10 + 1},5`).join("")}Z`;
    expect(long.length).toBeGreaterThan(MAX_PATH_LENGTH);
    expect(pointsOf(long)).toHaveLength(MAX_PATH_LENGTH / 8 + 1);
    expect(cutPathOk(long)).toBe(true);
  });

  it("throws on a path it cannot read, so a check over its points can never pass on an empty list", () => {
    expect(() => pointsOf("M 0 0 A 1 1 0 0 0 5 5")).toThrow();
    expect(() => pointsOf("M 0 0 L 400 0")).toThrow();
  });

  it.each(getJigsawCollection().map((p) => [p.n, p] as const))("picture %i: every piece's output stays inside that piece's box", (_n, picture) => {
    for (let piece = 0; piece < 9; piece++) {
      const out = clipShapesToPiece(picture.shapes, piece);
      expect(out.length, `piece ${piece} shows some drawing`).toBeGreaterThan(0);
      for (const s of out) {
        expect(cutPathOk(s.d), s.d.slice(0, 200)).toBe(true);
        const pts = pointsOf(s.d);
        expect(pts.length).toBeGreaterThan(1);
        expect(pts.every(inside(pieceBounds(piece))), `piece ${piece}: ${s.d.slice(0, 200)}`).toBe(true);
      }
    }
  });
});
