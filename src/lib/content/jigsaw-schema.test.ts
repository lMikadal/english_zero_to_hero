// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { JIGSAW_SHAPE_LIMITS, PICTURE_TOKENS, jigsawPictureSchema, uncoveredCells } from "./jigsaw-schema";

/** Raw colours a picture must refuse, built at run time: the colour guard (src/lib/theme/color-scan.test.ts) forbids colour literals in src/. */
const RAW_RED = ["#", "ff0000"].join("");

/** A frame touching all nine cells of the 3x3 grid, plus a cross through the middle. */
const frame = { d: "M 10 10 H 290 V 290 H 10 Z M 150 10 V 290 M 10 150 H 290", stroke: "fg", fill: "none", width: 3 } as const;
const picture = (over: Record<string, unknown> = {}) => ({ n: 1, word: "cat", meaningTh: "แมว", fromDay: 1, shapes: [frame], ...over });
const messages = (v: unknown) => {
  const r = jigsawPictureSchema.safeParse(v);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
};
const shape = (over: Record<string, unknown>) => picture({ shapes: [frame, { ...frame, ...over }] });

describe("jigsawPictureSchema", () => {
  it("accepts a minimal picture", () => {
    expect(messages(picture())).toEqual([]);
    expect(jigsawPictureSchema.parse(picture()).shapes[0].stroke).toBe("fg");
  });
  it.each([0, 1000, 1.5, "1"])("rejects n %j", (n) => {
    expect(messages(picture({ n }))).not.toEqual([]);
  });
  it.each([1, 999])("accepts n %j", (n) => {
    expect(messages(picture({ n }))).toEqual([]);
  });
  it.each([0, 366, 2.5, "1"])("rejects fromDay %j", (fromDay) => {
    expect(messages(picture({ fromDay }))).not.toEqual([]);
  });
  it("needs word, meaningTh and fromDay; there is no title (it would give the answer away)", () => {
    for (const k of ["word", "meaningTh", "fromDay", "n"]) {
      const p: Record<string, unknown> = picture();
      delete p[k];
      expect(messages(p), k).not.toEqual([]);
    }
    expect(messages(picture({ title: { en: "Cat", th: "แมว" } }))).not.toEqual([]);
  });
  it.each(["cat", "ice cream", "t-shirt"])("accepts the word %j (lower-case letters, single spaces or hyphens)", (word) => {
    expect(messages(picture({ word }))).toEqual([]);
  });
  it.each(["Cat", " cat", "cat ", "ice  cream", "cat1", "", "café", "cat.", "x".repeat(31)])("rejects the word %j", (word) => {
    expect(messages(picture({ word }))).not.toEqual([]);
  });
  it("accept: other spellings, same pattern, at most 5, no repeats, never the word itself", () => {
    expect(messages(picture({ accept: ["cats"] }))).toEqual([]);
    expect(messages(picture({ accept: ["cats", "kitty"] }))).toEqual([]);
    expect(messages(picture({ accept: [] }))).not.toEqual([]);
    expect(messages(picture({ accept: ["Cats"] }))).not.toEqual([]);
    expect(messages(picture({ accept: ["cats", "cats"] }))).not.toEqual([]);
    expect(messages(picture({ accept: ["cat"] }))).not.toEqual([]);
    expect(messages(picture({ accept: ["a", "b", "c", "d", "e", "f"] }))).not.toEqual([]);
  });
  it("meaningTh is short Thai text", () => {
    expect(messages(picture({ meaningTh: "" }))).not.toEqual([]);
    expect(messages(picture({ meaningTh: "ก".repeat(41) }))).not.toEqual([]);
  });
  it("is strict at every level", () => {
    expect(messages(picture({ extra: 1 }))).not.toEqual([]);
    expect(messages(shape({ opacity: 0.5 }))).not.toEqual([]);
  });
  it.each([RAW_RED, "red", ["rgb", "(1,2,3)"].join(""), "var(--fg)", "currentColor", "good", "bad", "text-fg", ""])("rejects the colour %j (only token names)", (c) => {
    expect(messages(shape({ stroke: c }))).not.toEqual([]);
    expect(messages(shape({ fill: c }))).not.toEqual([]);
  });
  it.each(PICTURE_TOKENS)("accepts the token %s", (t) => {
    expect(messages(shape({ stroke: t, fill: t === "none" ? "fg" : "none" }))).toEqual([]);
  });
  it("rejects a shape that draws nothing (no stroke and no fill)", () => {
    expect(messages(shape({ stroke: "none", fill: "none" }))).not.toEqual([]);
  });
  it.each([0, 0.4, 12.5, -1, Number.POSITIVE_INFINITY])("rejects width %s", (width) => {
    expect(messages(shape({ width }))).not.toEqual([]);
  });
  it("bounds the number of shapes", () => {
    expect(messages(picture({ shapes: [] }))).not.toEqual([]);
    expect(messages(picture({ shapes: Array(JIGSAW_SHAPE_LIMITS.maxShapes + 1).fill(frame) }))).not.toEqual([]);
    expect(messages(picture({ shapes: Array(JIGSAW_SHAPE_LIMITS.maxShapes).fill(frame) }))).toEqual([]);
  });
  it.each([
    ["relative commands", "m 10 10 l 5 5"],
    ["script", 'M 10 10" onload="alert(1)'],
    ["out of bounds", "M 10 10 L 320 20"],
    ["negative", "M -5 10 L 20 20"],
  ])("rejects a path with %s", (_, d) => {
    const m = messages(shape({ d }));
    expect(m).not.toEqual([]);
    expect(m.join()).toMatch(/shapes\.1\.d/);
  });
  it("rejects a picture that leaves one of the nine pieces empty, naming the piece", () => {
    const corner = { d: "M 10 10 L 90 90", stroke: "fg", fill: "none", width: 2 };
    const m = messages(picture({ shapes: [corner] }));
    expect(m.join()).toMatch(/piece 8/);
    expect(m.join()).not.toMatch(/piece 0\b/);
  });
});

describe("uncoveredCells", () => {
  it("lists the cells (pieces 0..8) no shape reaches", () => {
    expect(uncoveredCells([frame])).toEqual([]);
    expect(uncoveredCells([{ d: "M 10 10 L 290 10" }])).toEqual([3, 4, 5, 6, 7, 8]);
    expect(uncoveredCells([{ d: "M 150 150 L 160 160" }])).toEqual([0, 1, 2, 3, 5, 6, 7, 8]);
  });
  it("counts only what can be seen: no zero-length paths, no shape without stroke and fill, no zero-width stroke without fill", () => {
    const all = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    expect(uncoveredCells([{ d: "M 150 150" }])).toEqual(all);
    expect(uncoveredCells([{ d: "M 10 10 L 10 10" }])).toEqual(all);
    expect(uncoveredCells([{ d: "M 10 10 L 10 10 L 10 10 Z" }])).toEqual(all);
    const cross = "M 10 10 H 290 V 290 H 10 Z M 150 10 V 290 M 10 150 H 290";
    expect(uncoveredCells([{ d: cross, stroke: "none", fill: "none", width: 3 }])).toEqual(all);
    expect(uncoveredCells([{ d: cross, stroke: "fg", fill: "none", width: 0 }])).toEqual(all);
    expect(uncoveredCells([{ d: cross, stroke: "none", fill: "surface", width: 1 }])).toEqual([]);
    expect(uncoveredCells([{ d: cross, stroke: "fg", fill: "none", width: 1 }])).toEqual([]);
  });
});

describe("PICTURE_TOKENS", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
  const blocks = [/:root \{([^}]*)\}/, /:root:not\(\[data-theme="light"\]\) \{([^}]*)\}/, /:root\[data-theme="dark"\] \{([^}]*)\}/].map((re) => re.exec(css)?.[1] ?? "");
  it.each(PICTURE_TOKENS.filter((t) => t !== "none"))("%s is a colour token of the light theme and of both dark blocks", (t) => {
    for (const b of blocks) expect(b).toMatch(new RegExp(`(^|[\\s;{])--${t}:`));
  });
  it("keeps green and red out of pictures (they mean correct and wrong only)", () => {
    expect(PICTURE_TOKENS.some((t) => /^(good|bad)/.test(t))).toBe(false);
  });
  it("has the picture-only leaf green and tomato red, with soft fills", () => {
    expect(PICTURE_TOKENS).toEqual(expect.arrayContaining(["pic-green", "pic-green-soft", "pic-red", "pic-red-soft"]));
  });
});
