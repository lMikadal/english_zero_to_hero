// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PIECES_PER_PICTURE } from "@/lib/rewards/config";
import { PIECE_PATHS, pieceEdges, piecePath, reverseEdge, type Segment } from "./mask";
import { parsePath, VIEWBOX } from "./svg-path";

const pieces = Array.from({ length: PIECES_PER_PICTURE }, (_, i) => i);
const CELL = VIEWBOX / 3;

/** The path string read back into segments, so the tests check what a renderer receives, not the builder's own data. */
function segmentsOf(d: string): Segment[] {
  const r = parsePath(d);
  if (!r.ok) throw new Error(r.error);
  const out: Segment[] = [];
  let at: [number, number] = [0, 0];
  for (const { cmd, args } of r.commands) {
    if (cmd === "M") at = [args[0], args[1]];
    else if (cmd === "L") {
      out.push({ kind: "L", from: at, to: [args[0], args[1]] });
      at = [args[0], args[1]];
    } else if (cmd === "C") {
      out.push({ kind: "C", from: at, c1: [args[0], args[1]], c2: [args[2], args[3]], to: [args[4], args[5]] });
      at = [args[4], args[5]];
    } else if (cmd !== "Z") throw new Error(`unexpected ${cmd}`);
  }
  return out;
}

const edgesOf = (i: number) => pieceEdges(i);
const sideCount = (i: number) => {
  const e = edgesOf(i);
  return e.top.length + e.right.length + e.bottom.length + e.left.length;
};

describe("piecePath", () => {
  it.each(pieces)("piece %i is one closed subpath inside the viewBox, starting at its cell's top-left corner", (i) => {
    const d = piecePath(i);
    expect(parsePath(d).ok).toBe(true);
    expect(d.match(/M/g)).toHaveLength(1);
    expect(d.trim().endsWith("Z")).toBe(true);
    const segs = segmentsOf(d);
    const [r, c] = [Math.floor(i / 3), i % 3];
    expect(segs[0].from).toEqual([c * CELL, r * CELL]);
    expect(segs.at(-1)!.to).toEqual(segs[0].from);
    for (let k = 1; k < segs.length; k++) expect(segs[k].from).toEqual(segs[k - 1].to); // no jumps
    expect(segs).toHaveLength(sideCount(i));
  });

  it("the path is exactly the four edges in order top, right, bottom, left", () => {
    for (const i of pieces) {
      const e = edgesOf(i);
      expect(segmentsOf(piecePath(i))).toEqual([...e.top, ...e.right, ...e.bottom, ...e.left]);
    }
  });

  it("outer edges are one straight line on the border of the board", () => {
    for (const i of pieces) {
      const [r, c] = [Math.floor(i / 3), i % 3];
      const e = edgesOf(i);
      const x0 = c * CELL, x1 = x0 + CELL, y0 = r * CELL, y1 = y0 + CELL;
      if (r === 0) expect(e.top).toEqual([{ kind: "L", from: [x0, 0], to: [x1, 0] }]);
      if (r === 2) expect(e.bottom).toEqual([{ kind: "L", from: [x1, VIEWBOX], to: [x0, VIEWBOX] }]);
      if (c === 0) expect(e.left).toEqual([{ kind: "L", from: [0, y1], to: [0, y0] }]);
      if (c === 2) expect(e.right).toEqual([{ kind: "L", from: [VIEWBOX, y0], to: [VIEWBOX, y1] }]);
    }
  });

  it("inner edges are curved (a tab or a blank), never a straight line", () => {
    for (const i of pieces) {
      const [r, c] = [Math.floor(i / 3), i % 3];
      const e = edgesOf(i);
      const inner = [r > 0 && e.top, c < 2 && e.right, r < 2 && e.bottom, c > 0 && e.left].filter((x): x is Segment[] => !!x);
      for (const edge of inner) {
        expect(edge.length).toBeGreaterThan(1);
        expect(edge.every((s) => s.kind === "C")).toBe(true);
      }
    }
  });

  it("each shared inner edge is exactly the reverse of the neighbour's (the pieces tile with no gap or overlap)", () => {
    for (const i of pieces) {
      const [r, c] = [Math.floor(i / 3), i % 3];
      const mine = segmentsOf(piecePath(i));
      const e = edgesOf(i);
      // positions of the right and bottom edges inside the parsed path
      const rightAt = e.top.length;
      const bottomAt = rightAt + e.right.length;
      if (c < 2) {
        const n = edgesOf(i + 1);
        const theirs = segmentsOf(piecePath(i + 1));
        const theirLeft = theirs.slice(theirs.length - n.left.length);
        expect(mine.slice(rightAt, rightAt + e.right.length)).toEqual(reverseEdge(theirLeft));
      }
      if (r < 2) {
        const theirs = segmentsOf(piecePath(i + 3));
        const theirTop = theirs.slice(0, edgesOf(i + 3).top.length);
        expect(mine.slice(bottomAt, bottomAt + e.bottom.length)).toEqual(reverseEdge(theirTop));
      }
    }
  });

  it("tabs alternate: some inner edges stick out of a piece and some cut in", () => {
    // the middle piece has four inner edges; a board of only tabs or only blanks would not be a jigsaw
    const centre = segmentsOf(piecePath(4));
    const xs = centre.flatMap((s) => (s.kind === "C" ? [s.c1[0], s.c2[0], s.to[0]] : [s.to[0]]));
    const ys = centre.flatMap((s) => (s.kind === "C" ? [s.c1[1], s.c2[1], s.to[1]] : [s.to[1]]));
    const out = xs.some((x) => x < CELL || x > 2 * CELL) || ys.some((y) => y < CELL || y > 2 * CELL);
    const inside = (v: number) => v > CELL + 10 && v < 2 * CELL - 10;
    expect(out).toBe(true);
    expect(centre.some((s) => s.kind === "C" && (inside(s.to[0]) && inside(s.to[1])))).toBe(true);
  });

  it("reverseEdge undoes itself and swaps the control points", () => {
    const edge: Segment[] = [
      { kind: "C", from: [0, 0], c1: [1, 2], c2: [3, 4], to: [5, 6] },
      { kind: "L", from: [5, 6], to: [7, 8] },
    ];
    expect(reverseEdge(edge)).toEqual([
      { kind: "L", from: [7, 8], to: [5, 6] },
      { kind: "C", from: [5, 6], c1: [3, 4], c2: [1, 2], to: [0, 0] },
    ]);
    expect(reverseEdge(reverseEdge(edge))).toEqual(edge);
  });

  it("is deterministic and PIECE_PATHS holds the nine strings", () => {
    expect(pieces.map(piecePath)).toEqual(pieces.map(piecePath));
    expect(PIECE_PATHS).toEqual(pieces.map(piecePath));
  });

  it.each([-1, 9, 1.5, Number.NaN])("throws for a piece that does not exist (%s)", (i) => {
    expect(() => piecePath(i)).toThrow();
  });
});
