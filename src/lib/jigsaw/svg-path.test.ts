// @vitest-environment node
import { describe, expect, it } from "vitest";
import { MAX_PATH_LENGTH, VIEWBOX, parsePath, samplePath } from "./svg-path";

const err = (d: string) => {
  const r = parsePath(d);
  return r.ok ? null : r.error;
};

describe("parsePath: the safe path grammar of a picture shape", () => {
  it.each([
    "M 10 10 L 290 290",
    "M10,10L290,290Z",
    "M 0 0 H 300 V 300 H 0 Z",
    "M 10 20 C 30 40 50 60 70 80",
    "M 10 20 Q 30 40 50 60",
    "M\t10\r\n10 L 20 20",
    "M 10,10 L 20 , 20",
    "M 1.5 .5 L 2.25 299.75",
    "M 10 10 L 20 20 30 30 40 40", // implicit repeat of L
    "M 10 10 20 20", // after M the pairs are lines
  ])("accepts %s", (d) => {
    expect(err(d)).toBeNull();
  });

  it.each([
    ["", "empty"],
    ["L 10 10", "must start with m"],
    ["m 10 10 l 5 5", "relative"],
    ["M 10 10 X 5 5", "unknown"],
    ["M 10 10 L 5", "number"],
    ["M 10 10 L 5 5 6", "number"],
    ["M 10 10 L 1e2 5", "number"],
    ["M 10 10 L 5px 5", "unknown"],
    ["M 10 10 Z 5", "number"],
    // S and T reflect a control point the file does not hold, and an arc bulges past its ends: neither can be bounded cheaply
    ["M 0 0 C 0 0 10 10 300 300 S 0 300 0 300", "unknown"],
    ["M 10 20 Q 30 40 50 60 T 90 100", "unknown"],
    ["M 0 0 A 300 300 0 1 1 300 0", "unknown"],
    // separators are what SVG accepts: space, tab, CR, LF, and a comma only between two numbers
    ["M 10\u00a010 L 20 20", "unknown"],
    ["M 10\u202810 L 20 20", "unknown"],
    ["M 10\f10 L 20 20", "unknown"],
    ["M,10 10 L 20 20", "comma"],
    ["M 10 10,L 20 20", "comma"],
    ["M 1 2 L 3 4,", "comma"],
    ["M 1,,2 L 3 4", "comma"],
    ['M 10 10" onload="x', "unknown"],
    ["M 10 10 L url(#a) 5", "unknown"],
  ])("rejects %j (%s)", (d, word) => {
    expect(err(d)?.toLowerCase()).toContain(word);
  });

  it.each([
    "M -1 10 L 20 20",
    "M 10 10 L 301 20",
    "M 10 10 H 300.5",
    "M 10 10 V -0.5",
    "M 10 10 C 400 0 20 20 30 30",
    "M 10 10 Q 20 20 30 310",
  ])("rejects coordinates outside the viewBox: %s", (d) => {
    expect(err(d)).toMatch(/outside/);
  });

  it("rejects a path longer than the limit", () => {
    const d = `M 10 10${" L 20 20".repeat(MAX_PATH_LENGTH / 7)}`;
    expect(d.length).toBeGreaterThan(MAX_PATH_LENGTH);
    expect(err(d)).toMatch(/long/);
  });

  it("returns the commands with their numbers", () => {
    const r = parsePath("M 1 2 L 3 4 Z");
    expect(r).toEqual({ ok: true, commands: [{ cmd: "M", args: [1, 2] }, { cmd: "L", args: [3, 4] }, { cmd: "Z", args: [] }] });
  });

  it("rejects a long path quickly (the scan is linear)", () => {
    const d = `M 1 1${" 1,".repeat(1300)}`.slice(0, 4000);
    const t = performance.now();
    expect(parsePath(d).ok).toBe(false);
    expect(performance.now() - t).toBeLessThan(200);
  });

  it("uses a 300 viewBox", () => {
    expect(VIEWBOX).toBe(300);
  });
});

describe("samplePath: points on the drawn outline (for the 9-cell coverage rule)", () => {
  const pts = (d: string) => {
    const r = parsePath(d);
    if (!r.ok) throw new Error(r.error);
    return samplePath(r.commands);
  };
  it("includes points along a straight line, not only its ends", () => {
    expect(pts("M 10 150 L 290 150").some(([x]) => x > 100 && x < 200)).toBe(true);
  });
  it("follows H and V from the current point", () => {
    const p = pts("M 10 10 H 290 V 290");
    expect(p).toContainEqual([290, 10]);
    expect(p).toContainEqual([290, 290]);
  });
  it("includes points along a curve", () => {
    expect(pts("M 10 10 C 10 290 290 290 290 10").some(([, y]) => y > 200)).toBe(true);
  });
  it("closes back to the start of the subpath on Z", () => {
    expect(pts("M 10 10 L 290 10 L 290 290 Z").some(([x, y]) => x < 150 && y < 150 && x > 20)).toBe(true);
  });
});
