// The safe SVG path grammar of a jigsaw picture shape (content/jigsaw/, docs/CONTENT_SCHEMA.md "ภาพจิ๊กซอว์").
// Client-safe and pure. Only the absolute commands M L H V C Q Z and plain numbers: no relative commands (so every
// coordinate can be checked against the viewBox without tracking a current point), no exponents, no units.
//
// Why the bound is real: lines stay between their ends, and a C or Q curve stays inside the convex hull of its end and
// control points. With every one of those numbers inside 0..300, the whole outline stays inside the box. S and T are left
// out because they use a reflected control point the file does not hold, and A because an arc bulges past its ends.
// (A stroke still spreads width/2 past the outline; the renderer clips to the viewBox.)

/** Pictures and piece masks are drawn on a square viewBox "0 0 300 300". */
export const VIEWBOX = 300;
/** The longest `d` a shape may have (characters). */
export const MAX_PATH_LENGTH = 4000;

export type PathCommandName = "M" | "L" | "H" | "V" | "C" | "Q" | "Z";
export type PathCommand = { cmd: PathCommandName; args: number[] };
export type Point = [number, number];

/** Numbers per command (a command may repeat its group: "L 1 2 3 4" is two lines; extra pairs after M are lines). */
const ARITY: Record<PathCommandName, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, Z: 0 };
const isCommand = (ch: string): ch is PathCommandName => ch in ARITY;
/** SVG's own whitespace: space, tab, CR, LF (not NBSP, form feed or other Unicode spaces). */
const isSpace = (ch: string) => ch === " " || ch === "\t" || ch === "\r" || ch === "\n";
const isDigit = (ch: string) => ch >= "0" && ch <= "9";

const inside = (v: number) => v >= 0 && v <= VIEWBOX;

type Token = PathCommandName | number;

/**
 * One left-to-right pass (linear in the length): commands, numbers (-?digits[.digits] or -?.digits) and separators.
 * A comma is allowed only between two numbers, with optional whitespace around it.
 */
function tokenize(d: string): { tokens: Token[] } | { error: string } {
  const tokens: Token[] = [];
  const near = (i: number) => JSON.stringify(d.slice(i, i + 12));
  let i = 0;
  let commaPending = false;
  while (i < d.length) {
    const ch = d[i];
    if (isSpace(ch)) { i++; continue; }
    if (ch === ",") {
      if (commaPending || typeof tokens.at(-1) !== "number") return { error: `a comma may only stand between two numbers (near ${near(i)})` };
      commaPending = true;
      i++;
      continue;
    }
    if (isCommand(ch)) {
      if (commaPending) return { error: `a comma may only stand between two numbers (before ${ch})` };
      tokens.push(ch);
      i++;
      continue;
    }
    if (ch === "-" || ch === "." || isDigit(ch)) {
      const start = i;
      if (d[i] === "-") i++;
      let digits = 0;
      while (i < d.length && isDigit(d[i])) { i++; digits++; }
      if (d[i] === ".") {
        i++;
        let frac = 0;
        while (i < d.length && isDigit(d[i])) { i++; frac++; }
        if (frac === 0) return { error: `bad number near ${near(start)}` };
        digits += frac;
      }
      if (digits === 0) return { error: `bad number near ${near(start)}` };
      if (d[i] === "e" || d[i] === "E") return { error: `bad number near ${near(start)}: exponents are not allowed` };
      tokens.push(Number(d.slice(start, i)));
      commaPending = false;
      continue;
    }
    if ("mlhvcqz".includes(ch)) return { error: `relative (lower-case) commands are not allowed: use absolute ones (near ${near(i)})` };
    return { error: `unknown command or character near ${near(i)} (allowed: M L H V C Q Z, numbers, spaces and commas between numbers)` };
  }
  if (commaPending) return { error: "a comma may only stand between two numbers (the path ends with one)" };
  return { tokens };
}

/**
 * Parses `d`, or says what is wrong with it (grammar, size or a coordinate outside the viewBox). `maxLength` defaults to the
 * content cap; only code reading generated paths (the server's cut pieces, src/lib/jigsaw/clip.ts) passes a larger one.
 */
export function parsePath(d: string, { maxLength = MAX_PATH_LENGTH }: { maxLength?: number } = {}): { ok: true; commands: PathCommand[] } | { ok: false; error: string } {
  if (d.length > maxLength) return { ok: false, error: `the path is too long (${d.length} characters, at most ${maxLength})` };
  const t = tokenize(d);
  if ("error" in t) return { ok: false, error: t.error };
  const { tokens } = t;
  if (tokens.length === 0) return { ok: false, error: "the path is empty" };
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
    if (n === 0) {
      commands.push({ cmd, args: [] });
      continue;
    }
    // every number of every command is a coordinate (H: x, V: y, the rest x y pairs)
    const bad = args.find((v) => !inside(v));
    if (bad !== undefined) return { ok: false, error: `${cmd} ${args.join(" ")}: ${bad} is outside the viewBox 0..${VIEWBOX}` };
    // after M, further pairs are lines (SVG rule); split them so the commands list is unambiguous
    for (let k = 0; k < args.length; k += n) commands.push({ cmd: cmd === "M" && k > 0 ? "L" : cmd, args: args.slice(k, k + n) });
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
 * Points on the outline a path draws: the start of every subpath plus a few points along each line and curve. Used by the
 * "every piece has some drawing" rule. A cheap sample of the OUTLINE, not exact geometry: the inside of a fill is not
 * sampled, and a stroke that only grazes a cell between two samples is missed.
 */
export function samplePath(commands: readonly PathCommand[]): Point[] {
  const out: Point[] = [];
  let at: Point = [0, 0];
  let start: Point = [0, 0];
  const along = (f: (t: number) => Point) => {
    for (let s = 1; s <= STEPS; s++) out.push(f(s / STEPS));
  };
  for (const { cmd, args: a } of commands) {
    const from = at;
    let to: Point = at;
    switch (cmd) {
      case "M": to = [a[0], a[1]]; start = to; out.push(to); break;
      case "L": to = [a[0], a[1]]; along((t) => lerp(from, to, t)); break;
      case "H": to = [a[0], at[1]]; along((t) => lerp(from, to, t)); break;
      case "V": to = [at[0], a[0]]; along((t) => lerp(from, to, t)); break;
      case "Z": to = start; along((t) => lerp(from, to, t)); break;
      case "C": {
        const c1: Point = [a[0], a[1]], c2: Point = [a[2], a[3]];
        to = [a[4], a[5]];
        along((t) => cubic(from, c1, c2, to, t));
        break;
      }
      case "Q": {
        const c: Point = [a[0], a[1]];
        to = [a[2], a[3]];
        along((t) => quad(from, c, to, t));
        break;
      }
    }
    at = to;
  }
  return out;
}
