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

/** Signed area of a closed outline (curves flattened into 64 chords each, shoelace formula). */
function signedArea(segs: Segment[]): number {
  const pts: [number, number][] = [];
  for (const s of segs) {
    if (s.kind === "L") pts.push(s.to);
    else {
      for (let k = 1; k <= 64; k++) {
        const t = k / 64, u = 1 - t;
        const f = (j: 0 | 1) => u * u * u * s.from[j] + 3 * u * u * t * s.c1[j] + 3 * u * t * t * s.c2[j] + t * t * t * s.to[j];
        pts.push([f(0), f(1)]);
      }
    }
  }
  let a = 0;
  for (let k = 0; k < pts.length; k++) {
    const [x1, y1] = pts[k], [x2, y2] = pts[(k + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

type Kind = "tab" | "blank" | "straight";
/**
 * For each side of piece i, read from its path string alone: split the outline at the cell's corners, then see whether
 * that side's points go more than 10 units out of the cell (a knob, "tab"), into it (a cut-in, "blank"), or neither.
 */
function sideKinds(i: number): { top: Kind; right: Kind; bottom: Kind; left: Kind } {
  const [r, c] = [Math.floor(i / 3), i % 3];
  const [x0, y0, x1, y1] = [c * CELL, r * CELL, (c + 1) * CELL, (r + 1) * CELL];
  const corners = [[x1, y0], [x1, y1], [x0, y1], [x0, y0]];
  const sides: [number, number][][] = [[], [], [], []];
  let side = 0;
  for (const s of segmentsOf(piecePath(i))) {
    sides[side].push(...(s.kind === "C" ? [s.c1, s.c2, s.to] : [s.to]));
    if (s.to[0] === corners[side][0] && s.to[1] === corners[side][1]) side++;
  }
  expect(side).toBe(4);
  // outward distance of a point from each side's line
  const out = [(p: number[]) => y0 - p[1], (p: number[]) => p[0] - x1, (p: number[]) => p[1] - y1, (p: number[]) => x0 - p[0]];
  const kind = (k: number): Kind => {
    const d = sides[k].map(out[k]);
    const tab = Math.max(...d) > 10, blank = Math.min(...d) < -10;
    expect(tab && blank, `piece ${i} side ${k} both sticks out and cuts in`).toBe(false);
    return tab ? "tab" : blank ? "blank" : "straight";
  };
  return { top: kind(0), right: kind(1), bottom: kind(2), left: kind(3) };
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

  it("knobs stay within 28 units of their edge and within the edge's own 100-unit span (never into a corner)", () => {
    for (const i of pieces) {
      const [r, c] = [Math.floor(i / 3), i % 3];
      const nums = (piecePath(i).match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
      expect(nums.length % 2).toBe(0);
      for (let k = 0; k < nums.length; k += 2) {
        const [x, y] = [nums[k], nums[k + 1]];
        expect(x >= 0 && x <= VIEWBOX && y >= 0 && y <= VIEWBOX, `${x},${y}`).toBe(true);
        const outX = Math.max(c * CELL - x, x - (c + 1) * CELL, 0);
        const outY = Math.max(r * CELL - y, y - (r + 1) * CELL, 0);
        expect(outX, `piece ${i} at ${x},${y}`).toBeLessThanOrEqual(28);
        expect(outY, `piece ${i} at ${x},${y}`).toBeLessThanOrEqual(28);
        expect(outX > 0 && outY > 0, `piece ${i} reaches a diagonal neighbour at ${x},${y}`).toBe(false);
      }
    }
  });

  it("the nine pieces have the same winding and their areas add up to the whole board", () => {
    const areas = pieces.map((i) => signedArea(segmentsOf(piecePath(i))));
    const sign = Math.sign(areas[0]);
    expect(sign).not.toBe(0);
    for (const a of areas) expect(Math.sign(a)).toBe(sign);
    expect(Math.abs(areas.reduce((s, a) => s + a, 0))).toBeCloseTo(VIEWBOX * VIEWBOX, 0);
  });

  it("every inner edge is a knob on one side and the matching cut-in on the other; each adds or removes the same area", () => {
    const kinds = pieces.map((i) => sideKinds(i));
    // the two pieces of each inner edge see it the opposite way
    for (const i of pieces) {
      const [r, c] = [Math.floor(i / 3), i % 3];
      if (c < 2) expect([kinds[i].right, kinds[i + 1].left].sort()).toEqual(["blank", "tab"]);
      if (r < 2) expect([kinds[i].bottom, kinds[i + 3].top].sort()).toEqual(["blank", "tab"]);
    }
    // area = cell + K x (knobs - cut-ins), with one K > 0 for the whole board
    const net = pieces.map((i) => Object.values(kinds[i]).filter((k) => k === "tab").length - Object.values(kinds[i]).filter((k) => k === "blank").length);
    const areas = pieces.map((i) => Math.abs(signedArea(segmentsOf(piecePath(i)))));
    const ks = pieces.filter((i) => net[i] !== 0).map((i) => (areas[i] - CELL * CELL) / net[i]);
    expect(ks.length).toBeGreaterThan(0); // some piece has more knobs than cut-ins (or fewer)
    for (const k of ks) expect(k).toBeCloseTo(ks[0], 1);
    expect(ks[0]).toBeGreaterThan(100);
    for (const i of pieces) if (net[i] === 0) expect(areas[i]).toBeCloseTo(CELL * CELL, 1);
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
