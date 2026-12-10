// The outlines of the nine pieces of a jigsaw picture (3x3 on the 300x300 viewBox of src/lib/jigsaw/svg-path.ts).
// Client-safe and pure. A renderer clips the picture to piece i with `<clipPath><path d={piecePath(i)} /></clipPath>`.
//
// Edge design: the board's border is straight. Each of the 12 inner edges is built ONCE, as four cubic curves (a classic
// round knob on a narrow neck), and the two pieces that share it use it forwards and backwards. So neighbours meet on
// exactly the same curve: no gap and no overlap. Which side the knob sticks out to follows a fixed pattern (see verticalEdge).
import { PIECES_PER_PICTURE } from "@/lib/rewards/config";
import { VIEWBOX, type Point } from "./svg-path";

export type Segment = { kind: "L"; from: Point; to: Point } | { kind: "C"; from: Point; c1: Point; c2: Point; to: Point };
/** The four sides of a piece, clockwise from its top-left corner; each side runs in that clockwise direction. */
export type PieceEdges = { top: Segment[]; right: Segment[]; bottom: Segment[]; left: Segment[] };

const GRID = 3;
const CELL = VIEWBOX / GRID;

/**
 * One inner edge in local units: u runs 0..100 along the edge, v is the distance to the side the knob sticks out to.
 * The neck is 16 wide (u 42..58), the knob about 32 wide and 28 deep: knobs entering a piece from two neighbouring
 * sides cannot touch (they stay within u 32..68 of their own edge and 28 deep).
 */
const KNOB: readonly (readonly [Point, Point, Point])[] = [
  [[32, 0], [44, 0], [42, 8]],
  [[36, 20], [38, 28], [50, 28]],
  [[62, 28], [64, 20], [58, 8]],
  [[56, 0], [68, 0], [100, 0]],
];

const round = (n: number) => Math.round(n * 100) / 100 + 0; // + 0 turns -0 into 0

/** The edge from `a` to `b` (length CELL) with the knob on the side `side` (+1: to the right of the direction of travel in SVG coordinates, i.e. (dx,dy) -> (-dy,dx); -1: the other side). */
function knobEdge(a: Point, b: Point, side: 1 | -1): Segment[] {
  const dx = (b[0] - a[0]) / 100, dy = (b[1] - a[1]) / 100;
  const at = ([u, v]: Point): Point => [round(a[0] + u * dx - side * v * dy), round(a[1] + u * dy + side * v * dx)];
  let from = a;
  return KNOB.map(([c1, c2, to]) => {
    const seg: Segment = { kind: "C", from, c1: at(c1), c2: at(c2), to: at(to) };
    from = seg.to;
    return seg;
  });
}

/** The same edge travelled the other way: segments in reverse order, each with its ends (and control points) swapped. */
export function reverseEdge(edge: readonly Segment[]): Segment[] {
  return [...edge].reverse().map((s) => (s.kind === "L" ? { kind: "L", from: s.to, to: s.from } : { kind: "C", from: s.to, c1: s.c2, c2: s.c1, to: s.from }));
}

const corner = (row: number, col: number): Point => [col * CELL, row * CELL];
const line = (from: Point, to: Point): Segment[] => [{ kind: "L", from, to }];

/**
 * The vertical inner edge on the right of cell (row, col), running down, and the horizontal one below it, running right.
 * Both take their knob side from the checkerboard parity of (row, col); because the two directions differ, every piece
 * gets a mix of tabs and blanks (the middle piece: tabs top and bottom, blanks left and right).
 */
const verticalEdge = (row: number, col: number) => knobEdge(corner(row, col + 1), corner(row + 1, col + 1), (row + col) % 2 === 0 ? 1 : -1);
const horizontalEdge = (row: number, col: number) => knobEdge(corner(row + 1, col), corner(row + 1, col + 1), (row + col) % 2 === 0 ? 1 : -1);

export function pieceEdges(i: number): PieceEdges {
  if (!Number.isInteger(i) || i < 0 || i >= PIECES_PER_PICTURE) throw new RangeError(`no piece ${i} (pieces are 0..${PIECES_PER_PICTURE - 1})`);
  const row = Math.floor(i / GRID), col = i % GRID;
  const [tl, tr, br, bl] = [corner(row, col), corner(row, col + 1), corner(row + 1, col + 1), corner(row + 1, col)];
  return {
    top: row === 0 ? line(tl, tr) : horizontalEdge(row - 1, col),
    right: col === GRID - 1 ? line(tr, br) : verticalEdge(row, col),
    bottom: row === GRID - 1 ? line(br, bl) : reverseEdge(horizontalEdge(row, col)),
    left: col === 0 ? line(bl, tl) : reverseEdge(verticalEdge(row, col - 1)),
  };
}

const pt = (p: Point) => `${p[0]} ${p[1]}`;

/** The closed outline of piece i (0..8, row by row from the top-left) as an SVG path `d` on the 300x300 viewBox. */
export function piecePath(i: number): string {
  const e = pieceEdges(i);
  const segs = [...e.top, ...e.right, ...e.bottom, ...e.left];
  return [`M ${pt(segs[0].from)}`, ...segs.map((s) => (s.kind === "L" ? `L ${pt(s.to)}` : `C ${pt(s.c1)} ${pt(s.c2)} ${pt(s.to)}`)), "Z"].join(" ");
}

/** piecePath for every piece, in piece order. */
export const PIECE_PATHS: readonly string[] = Array.from({ length: PIECES_PER_PICTURE }, (_, i) => piecePath(i));
