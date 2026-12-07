// The icons, the manifest and the theme-color meta cannot read CSS variables, so brand-colors.ts holds real colour
// literals. This test is what keeps them equal to the design tokens: change a token in globals.css and it fails here.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DARK, LIGHT } from "./brand-colors";

const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`rule not found: ${selector}`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2].toLowerCase()]));
}
const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

describe("brand colours used outside CSS (src/lib/pwa/brand-colors.ts)", () => {
  const light = block(":root {");
  const dark = block(':root[data-theme="dark"] {');

  it("every LIGHT value equals the light-theme token of the same name", () => {
    expect(Object.keys(LIGHT).length).toBeGreaterThan(0);
    for (const [k, v] of Object.entries(LIGHT)) expect([k, v.toLowerCase()]).toEqual([k, light[kebab(k)]]);
  });

  it("every DARK value equals the dark-theme token of the same name", () => {
    expect(Object.keys(DARK).length).toBeGreaterThan(0);
    for (const [k, v] of Object.entries(DARK)) expect([k, v.toLowerCase()]).toEqual([k, dark[kebab(k)]]);
  });

  it("has what the icons and the manifest need", () => {
    expect(Object.keys(LIGHT).sort()).toEqual(["accent", "bg", "onAccent"]);
    expect(Object.keys(DARK)).toEqual(["bg"]);
  });
});
