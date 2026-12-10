// The safe SVG path grammar of a jigsaw picture shape (content/jigsaw/, docs/CONTENT_SCHEMA.md "ภาพจิ๊กซอว์").
// Client-safe and pure. Only absolute commands and plain numbers: no relative commands (so every coordinate can be checked
// against the viewBox without tracking a current point), no exponents, no units, nothing that is not a path.

/** Pictures and piece masks are drawn on a square viewBox "0 0 300 300". */
export const VIEWBOX = 300;
/** The longest `d` a shape may have (characters). */
export const MAX_PATH_LENGTH = 4000;

export type PathCommandName = "M" | "L" | "H" | "V" | "C" | "S" | "Q" | "T" | "A" | "Z";
export type PathCommand = { cmd: PathCommandName; args: number[] };
export type Point = [number, number];

/** Numbers per command (a command may repeat its group: "L 1 2 3 4" is two lines; extra pairs after M are lines). */
const ARITY: Record<PathCommandName, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const TOKEN = /\s*(?:([MLHVCSQTAZ])|(-?(?:\d+(?:\.\d+)?|\.\d+)))\s*,?/y;

const inside = (v: number) => v >= 0 && v <= VIEWBOX;

/** Which numbers of one group of `cmd` are coordinates: "x", "y" or null (an arc's radii, rotation and flags). */
function coordKinds(cmd: PathCommandName): ("x" | "y" | null)[] {
  switch (cmd) {
    case "H": return ["x"];
    case "V": return ["y"];
    case "A": return [null, null, null, null, null, "x", "y"];
    default: return Array.from({ length: ARITY[cmd] }, (_, i) => (i % 2 === 0 ? "x" : "y"));
  }
}

function groupProblem(cmd: PathCommandName, g: number[]): string | null {
  const kinds = coordKinds(cmd);
  for (let i = 0; i < g.length; i++) if (kinds[i] && !inside(g[i])) return `${cmd} ${g.join(" ")}: a coordinate is outside the viewBox 0..${VIEWBOX}`;
  if (cmd === "A") {
    const [rx, ry, rot, large, sweep] = g;
    if (!(rx > 0 && ry > 0)) return `A ${g.join(" ")}: a radius must be greater than 0`;
    if (rx > VIEWBOX || ry > VIEWBOX) return `A ${g.join(" ")}: a radius is outside the viewBox 0..${VIEWBOX}`;
    if (rot < -360 || rot > 360) return `A ${g.join(" ")}: the rotation must be -360..360`;
    if ((large !== 0 && large !== 1) || (sweep !== 0 && sweep !== 1)) return `A ${g.join(" ")}: an arc flag must be 0 or 1`;
  }
  return null;
}

/** Parses `d`, or says what is wrong with it (grammar, size or a coordinate outside the viewBox). */
export function parsePath(input: string): { ok: true; commands: PathCommand[] } | { ok: false; error: string } {
  let d = input;
  if (d.length > MAX_PATH_LENGTH) return { ok: false, error: `the path is too long (${d.length} characters, at most ${MAX_PATH_LENGTH})` };
  if (d.trim() === "") return { ok: false, error: "the path is empty" };
  if (/^[MLHVCSQTAZmlhvcsqtaz\d.,\s-]*$/.test(d) && /[mlhvcsqtaz]/.test(d)) return { ok: false, error: "relative (lower-case) commands are not allowed: use absolute ones" };
  if (/\d[eE]/.test(d)) return { ok: false, error: "bad number: exponents are not allowed" };
  d = d.trim();
  const tokens: (PathCommandName | number)[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < d.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(d);
    if (!m || TOKEN.lastIndex === at) {
      const near = d.slice(at, at + 12);
      return { ok: false, error: /^\s*-?[\d.]/.test(near) ? `bad number near "${near}"` : `unknown command or character near "${near}"` };
    }
    tokens.push(m[1] ? (m[1] as PathCommandName) : Number(m[2]));
  }
  if (tokens[0] !== "M") return { ok: false, error: "a path must start with M" };
  const commands: PathCommand[] = [];
  for (let i = 0; i < tokens.length; ) {
    const cmd = tokens[i++] as PathCommandName;
    const args: number[] = [];
    while (i < tokens.length && typeof tokens[i] === "number") args.push(tokens[i++] as number);
    const n = ARITY[cmd];
    if (n === 0 ? args.length > 0 : args.length === 0 || args.length % n !== 0) {
      return { ok: false, error: `${cmd} takes ${n === 0 ? "no number" : `${n} numbers (or a multiple)`}, got ${args.length}` };
    }
    for (let k = 0; k < args.length; k += Math.max(n, 1)) {
      const g = args.slice(k, k + n);
      const problem = groupProblem(cmd, g);
      if (problem) return { ok: false, error: problem };
      // after M, further pairs are lines (SVG rule); split them so the commands list is unambiguous
      commands.push({ cmd: cmd === "M" && k > 0 ? "L" : cmd, args: g });
    }
    if (n === 0) commands.push({ cmd, args: [] });
  }
  return { ok: true, commands };
}

const STEPS = 8;
const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const cubic = (p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point => {
  const u = 1 - t;
  const f = (i: 0 | 1) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i];
  return [f(0), f(1)];
};
const quad = (p0: Point, p1: Point, p2: Point, t: number): Point => {
  const u = 1 - t;
  const f = (i: 0 | 1) => u * u * p0[i] + 2 * u * t * p1[i] + t * t * p2[i];
  return [f(0), f(1)];
};

/**
 * Points on the outline a path draws: the ends of every command plus a few points along each line and curve (arcs: ends
 * only). Used by the "every piece has some drawing" rule; it is a cheap sample, not exact geometry.
 */
export function samplePath(commands: readonly PathCommand[]): Point[] {
  const out: Point[] = [];
  let at: Point = [0, 0];
  let start: Point = [0, 0];
  let lastCtrl: Point | null = null; // for S (cubic) and T (quadratic) reflections
  let lastKind: "C" | "Q" | null = null;
  const along = (f: (t: number) => Point) => {
    for (let s = 1; s <= STEPS; s++) out.push(f(s / STEPS));
  };
  const reflect = (kind: "C" | "Q"): Point => (lastCtrl && lastKind === kind ? [2 * at[0] - lastCtrl[0], 2 * at[1] - lastCtrl[1]] : at);
  for (const { cmd, args: a } of commands) {
    let to: Point = at;
    let ctrl: Point | null = null;
    let kind: "C" | "Q" | null = null;
    const from = at;
    switch (cmd) {
      case "M": to = [a[0], a[1]]; start = to; out.push(to); break;
      case "L": to = [a[0], a[1]]; along((t) => lerp(from, to, t)); break;
      case "H": to = [a[0], at[1]]; along((t) => lerp(from, to, t)); break;
      case "V": to = [at[0], a[0]]; along((t) => lerp(from, to, t)); break;
      case "Z": to = start; along((t) => lerp(from, to, t)); break;
      case "A": to = [a[5], a[6]]; out.push(to); break;
      case "C": {
        const c1: Point = [a[0], a[1]], c2: Point = [a[2], a[3]];
        to = [a[4], a[5]];
        along((t) => cubic(from, c1, c2, to, t));
        ctrl = c2; kind = "C";
        break;
      }
      case "S": {
        const c1 = reflect("C"), c2: Point = [a[0], a[1]];
        to = [a[2], a[3]];
        along((t) => cubic(from, c1, c2, to, t));
        ctrl = c2; kind = "C";
        break;
      }
      case "Q": {
        const c: Point = [a[0], a[1]];
        to = [a[2], a[3]];
        along((t) => quad(from, c, to, t));
        ctrl = c; kind = "Q";
        break;
      }
      case "T": {
        const c = reflect("Q");
        to = [a[0], a[1]];
        along((t) => quad(from, c, to, t));
        ctrl = c; kind = "Q";
        break;
      }
    }
    at = to;
    lastCtrl = ctrl;
    lastKind = kind;
  }
  return out;
}
