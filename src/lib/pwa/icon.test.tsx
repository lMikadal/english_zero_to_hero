// @vitest-environment node
// Renders the real icons (next/og) and decodes the PNG bytes: size, no transparency anywhere (iOS paints transparent
// pixels black), and for the maskable icon nothing but background outside the central safe zone (radius 40%).
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { LIGHT } from "./brand-colors";
import { ICONS, renderIcon } from "./icon";

type Png = { width: number; height: number; px: (x: number, y: number) => [number, number, number, number] };

/** Minimal PNG decoder for 8-bit RGB/RGBA, non-interlaced (what next/og writes). */
function decodePng(buf: Buffer): Png {
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  let off = 8;
  let width = 0, height = 0, colorType = 0;
  const idat: Buffer[] = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      expect(data[8]).toBe(8); // bit depth
      colorType = data[9];
      expect(data[12]).toBe(0); // no interlace
    } else if (type === "IDAT") idat.push(data);
    off += 12 + len;
  }
  expect([2, 6]).toContain(colorType);
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i];
      const a = i >= bpp ? out[y * stride + i - bpp] : 0;
      const b = y > 0 ? out[(y - 1) * stride + i] : 0;
      const c = i >= bpp && y > 0 ? out[(y - 1) * stride + i - bpp] : 0;
      const p = a + b - c;
      const pr = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      const v = f === 0 ? x : f === 1 ? x + a : f === 2 ? x + b : f === 3 ? x + ((a + b) >> 1) : x + pr;
      out[y * stride + i] = v & 0xff;
    }
  }
  return { width, height, px: (x, y) => { const o = y * stride + x * bpp; return [out[o], out[o + 1], out[o + 2], bpp === 4 ? out[o + 3] : 255]; } };
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 2);

async function render(name: keyof typeof ICONS): Promise<Png> {
  const res = renderIcon(ICONS[name]);
  expect(res.headers.get("content-type")).toBe("image/png");
  return decodePng(Buffer.from(await res.arrayBuffer()));
}

describe("PWA icons", () => {
  it("lists the manifest icons and the apple/favicon icons with their sizes", () => {
    expect(Object.fromEntries(Object.entries(ICONS).map(([k, v]) => [k, [v.size, v.purpose]]))).toEqual({
      "icon-192.png": [192, "any"],
      "icon-512.png": [512, "any"],
      "maskable-512.png": [512, "maskable"],
      apple: [180, "any"],
      favicon: [64, "any"],
    });
  });

  it.each(Object.keys(ICONS) as (keyof typeof ICONS)[])("%s: right size, fully opaque, accent background, mark in the on-accent colour", async (name) => {
    const png = await render(name);
    const size = ICONS[name].size;
    expect([png.width, png.height]).toEqual([size, size]);
    let onAccent = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const p = png.px(x, y);
        if (p[3] !== 255) throw new Error(`transparent pixel at ${x},${y}`);
        if (near(p.slice(0, 3), channels(LIGHT.onAccent))) onAccent++;
      }
    }
    for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1], [Math.floor(size / 2), 2]]) {
      expect(near(png.px(x, y).slice(0, 3), channels(LIGHT.accent))).toBe(true);
    }
    // the mark is visible: a real share of the pixels, not a speck and not the whole square
    expect(onAccent / (size * size)).toBeGreaterThan(0.05);
    expect(onAccent / (size * size)).toBeLessThan(0.4);
  });

  it("maskable: outside the central circle of radius 40% there is only background", async () => {
    const png = await render("maskable-512.png");
    const c = png.width / 2;
    for (let y = 0; y < png.height; y++) {
      for (let x = 0; x < png.width; x++) {
        if (Math.hypot(x + 0.5 - c, y + 0.5 - c) <= 0.4 * png.width) continue;
        if (!near(png.px(x, y).slice(0, 3), channels(LIGHT.accent))) throw new Error(`mark outside the safe zone at ${x},${y}`);
      }
    }
  });
});
