// Cuts a word picture down to one jigsaw piece ON THE SERVER, so the page never carries the drawing of a closed piece
// (docs/PROGRESS.md section 8). Pure; used by src/lib/server/jigsaw-view.ts.
//
// How: every shape is flattened to straight segments (curves sampled), then clipped to the piece's BOX: the bounding box of
// its outline with its knobs (src/lib/jigsaw/mask.ts), plus half the widest stroke. Fills are clipped as polygons
// (Sutherland-Hodgman against the box, which is convex); strokes as polylines (each segment cut to the box), so a filled
// and stroked shape becomes two shapes and the cut edge of a fill is never stroked. The screen then clips each piece's
// drawing to the exact piece outline (that clip is only visual: what was sent is still in the page).
// WHAT REACHES THE CLIENT beyond the open pieces: for every edge a closed piece shares with an open one, a band up to 34
// units (of 100: knob depth 28 + pad 6) deep along that edge, the full length of the box. Several open neighbours therefore
// reveal much of a closed piece; only its middle (35..65 on both axes) is never sent, which is no real guarantee about the
// drawing. The WORD is never sent (that is the rule). Known limit, docs/PLAN.md: clip to the piece outline polygon instead.
import { JIGSAW_SHAPE_LIMITS, type JigsawShape } from "@/lib/content/jigsaw-schema";
import type { DrawnShape } from "@/lib/rewards/view";
import { pieceEdges } from "./mask";
import { VIEWBOX, parsePath, type Point } from "./svg-path";

/** How far past a piece's outline its box reaches: half the widest stroke a picture may have. */
export const CLIP_PAD = JIGSAW_SHAPE_LIMITS.maxWidth / 2;
/** Straight segments per curve when flattening. */
const CURVE_STEPS = 16;

export type Box = { x0: number; y0: number; x1: number; y1: number };

const clamp = (v: number) => Math.min(VIEWBOX, Math.max(0, v));

/** The box of piece i: every point of its outline (control points included: a curve stays inside their hull) plus CLIP_PAD. */
export function pieceBounds(i: number): Box {
  const e = pieceEdges(i);
  const pts = [...e.top, ...e.right, ...e.bottom, ...e.left].flatMap((s) => (s.kind === "L" ? [s.from, s.to] : [s.from, s.c1, s.c2, s.to]));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  // on the 0.1 grid of the output numbers, outwards, so a point cut at the edge stays inside after rounding
  const down = (v: number) => clamp(Math.floor(v * 10) / 10), up = (v: number) => clamp(Math.ceil(v * 10) / 10);
  return { x0: down(Math.min(...xs) - CLIP_PAD), y0: down(Math.min(...ys) - CLIP_PAD), x1: up(Math.max(...xs) + CLIP_PAD), y1: up(Math.max(...ys) + CLIP_PAD) };
}

type Subpath = { points: Point[]; closed: boolean };

/** The subpaths of a safe-grammar path as polylines (curves sampled). An unparseable path gives none. */
function flatten(d: string): Subpath[] {
  const r = parsePath(d);
  if (!r.ok) return [];
  const out: Subpath[] = [];
  let cur: Subpath | null = null;
  let at: Point = [0, 0];
  const push = (p: Point) => {
    cur!.points.push(p);
    at = p;
  };
  for (const { cmd, args: a } of r.commands) {
    if (cmd === "M") {
      cur = { points: [[a[0], a[1]]], closed: false };
      out.push(cur);
      at = [a[0], a[1]];
      continue;
    }
    if (!cur) continue;
    const from = at;
    switch (cmd) {
      case "L": push([a[0], a[1]]); break;
      case "H": push([a[0], at[1]]); break;
      case "V": push([at[0], a[0]]); break;
      case "Z": {
        cur.closed = true;
        const start: Point = cur.points[0];
        at = start;
        // a new segment after Z starts a new subpath at the same point (SVG rule)
        cur = { points: [start], closed: false };
        out.push(cur);
        break;
      }
      case "C":
        for (let s = 1; s <= CURVE_STEPS; s++) {
          const t = s / CURVE_STEPS, u = 1 - t;
          push([
            u * u * u * from[0] + 3 * u * u * t * a[0] + 3 * u * t * t * a[2] + t * t * t * a[4],
            u * u * u * from[1] + 3 * u * u * t * a[1] + 3 * u * t * t * a[3] + t * t * t * a[5],
          ]);
        }
        break;
      case "Q":
        for (let s = 1; s <= CURVE_STEPS; s++) {
          const t = s / CURVE_STEPS, u = 1 - t;
          push([u * u * from[0] + 2 * u * t * a[0] + t * t * a[2], u * u * from[1] + 2 * u * t * a[1] + t * t * a[3]]);
        }
        break;
    }
  }
  return out.filter((s) => s.closed || s.points.length > 1);
}

/** Sutherland-Hodgman: the part of a polygon inside the box. */
function clipPolygon(points: readonly Point[], b: Box): Point[] {
  const edges: [(p: Point) => boolean, (p: Point, q: Point) => Point][] = [
    [(p) => p[0] >= b.x0, (p, q) => [b.x0, p[1] + ((q[1] - p[1]) * (b.x0 - p[0])) / (q[0] - p[0])]],
    [(p) => p[0] <= b.x1, (p, q) => [b.x1, p[1] + ((q[1] - p[1]) * (b.x1 - p[0])) / (q[0] - p[0])]],
    [(p) => p[1] >= b.y0, (p, q) => [p[0] + ((q[0] - p[0]) * (b.y0 - p[1])) / (q[1] - p[1]), b.y0]],
    [(p) => p[1] <= b.y1, (p, q) => [p[0] + ((q[0] - p[0]) * (b.y1 - p[1])) / (q[1] - p[1]), b.y1]],
  ];
  let poly = [...points];
  for (const [inside, cross] of edges) {
    if (poly.length === 0) break;
    const next: Point[] = [];
    for (let i = 0; i < poly.length; i++) {
      const cur = poly[i], prev = poly[(i + poly.length - 1) % poly.length];
      if (inside(cur)) {
        if (!inside(prev)) next.push(cross(prev, cur));
        next.push(cur);
      } else if (inside(prev)) next.push(cross(prev, cur));
    }
    poly = next;
  }
  return poly;
}

/** Liang-Barsky: the part of segment p-q inside the box, or null. */
function clipSegment(p: Point, q: Point, b: Box): [Point, Point] | null {
  const dx = q[0] - p[0], dy = q[1] - p[1];
  let t0 = 0, t1 = 1;
  for (const [pp, qq] of [[-dx, p[0] - b.x0], [dx, b.x1 - p[0]], [-dy, p[1] - b.y0], [dy, b.y1 - p[1]]]) {
    if (pp === 0) {
      if (qq < 0) return null;
      continue;
    }
    const r = qq / pp;
    if (pp < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return null;
  }
  return [[p[0] + t0 * dx, p[1] + t0 * dy], [p[0] + t1 * dx, p[1] + t1 * dy]];
}

/** The runs of a polyline inside the box (a run breaks where the line leaves the box). */
function clipPolyline(points: readonly Point[], b: Box): Point[][] {
  const runs: Point[][] = [];
  let run: Point[] | null = null;
  for (let i = 1; i < points.length; i++) {
    const seg = clipSegment(points[i - 1], points[i], b);
    if (!seg) {
      run = null;
      continue;
    }
    const [a, c] = seg;
    const joins = run && run.length > 0 && run[run.length - 1][0] === a[0] && run[run.length - 1][1] === a[1];
    if (!joins) {
      run = [a];
      runs.push(run);
    }
    run!.push(c);
    // the segment was cut at its far end: the next one starts outside
    if (c[0] !== points[i][0] || c[1] !== points[i][1]) run = null;
  }
  return runs;
}

/** One decimal, no "-0"; numbers joined by commas (a form the content files never use, so a cut path never repeats a source path by accident). */
const num = (v: number) => String(Math.round(v * 10) / 10 + 0);
const pt = (p: Point) => `${num(p[0])},${num(p[1])}`;
const polyD = (pts: readonly Point[], close: boolean) => `M${pt(pts[0])}${pts.slice(1).map((p) => `L${pt(p)}`).join("")}${close ? "Z" : ""}`;

/**
 * Every coordinate pair of a path (H and V resolved against the current point). For tests and checks: it reads cut paths
 * longer than the content cap, and throws on a path it cannot read, so a check over its points never passes on an empty list.
 */
export function pointsOf(d: string): Point[] {
  const r = parsePath(d, { maxLength: Infinity });
  if (!r.ok) throw new Error(`pointsOf: ${r.error}`);
  const out: Point[] = [];
  let at: Point = [0, 0];
  let start: Point = [0, 0];
  for (const { cmd, args } of r.commands) {
    if (cmd === "Z") {
      at = start;
      continue;
    }
    if (cmd === "H") at = [args[0], at[1]];
    else if (cmd === "V") at = [at[0], args[0]];
    else {
      for (let k = 0; k < args.length; k += 2) out.push([args[k], args[k + 1]]);
      at = [args[args.length - 2], args[args.length - 1]];
      if (cmd === "M") start = at;
      continue;
    }
    out.push(at);
  }
  return out;
}

/** The drawing of piece i (0..8): each shape's fill and stroke clipped to the piece's box; shapes outside it are dropped. */
export function clipShapesToPiece(shapes: readonly JigsawShape[], piece: number): DrawnShape[] {
  const box = pieceBounds(piece);
  const out: DrawnShape[] = [];
  for (const s of shapes) {
    const subs = flatten(s.d);
    if (s.fill !== "none") {
      const d = subs
        .map((sub) => clipPolygon(sub.points, box))
        .filter((poly) => poly.length >= 3)
        .map((poly) => polyD(poly, true))
        .join("");
      if (d) out.push({ d, stroke: "none", fill: s.fill, width: s.width });
    }
    if (s.stroke !== "none" && s.width > 0) {
      const d = subs
        .flatMap((sub) => clipPolyline(sub.closed ? [...sub.points, sub.points[0]] : sub.points, box))
        .filter((run) => run.length >= 2)
        .map((run) => polyD(run, false))
        .join("");
      if (d) out.push({ d, stroke: s.stroke, fill: "none", width: s.width });
    }
  }
  return out;
}
