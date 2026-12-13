// @vitest-environment node
// Picture-only colours (decided 2026-12-13): pic-green and pic-red exist so a word picture can draw a leaf green and an apple
// red, while on every screen green and red keep meaning correct and wrong only (.claude/skills/ezh-ui). This guard keeps
// them inside word pictures: no component, class or style outside the picture renderer may name them.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { paint } from "@/components/rewards/drawing";
import { PICTURE_TOKENS } from "@/lib/content/jigsaw-schema";
import { findColorViolations } from "./color-scan";

const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const PIC = ["pic-green", "pic-green-soft", "pic-red", "pic-red-soft"];
const blocks = [/:root \{([^}]*)\}/, /:root:not\(\[data-theme="light"\]\) \{([^}]*)\}/, /:root\[data-theme="dark"\] \{([^}]*)\}/].map((re) => re.exec(css)?.[1] ?? "");

// Where the names may appear: the definitions (globals.css), the list of picture colours (jigsaw-schema.ts) and the
// tests that check them. The renderer (src/components/rewards/drawing.tsx) paints any picture token as var(--<token>)
// and so never needs to spell a name.
const ALLOWED = new Set([
  "src/app/globals.css",
  "src/lib/content/jigsaw-schema.ts",
  "src/lib/content/jigsaw-schema.test.ts",
  "src/lib/theme/tokens.test.ts",
  "src/lib/theme/picture-colours.test.ts",
]);

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.(tsx?|css|mjs|js)$/.test(e.name) ? [p] : [];
  });
}

describe("picture-only colours", () => {
  it("are picture tokens, and pictures still cannot use good or bad", () => {
    expect(PICTURE_TOKENS).toEqual(expect.arrayContaining(PIC));
    expect(PICTURE_TOKENS.some((t) => /^(good|bad)/.test(t))).toBe(false);
  });

  it("every picture token is painted as its own CSS variable, defined in the light block and both dark blocks", () => {
    for (const t of PICTURE_TOKENS) {
      if (t === "none") {
        expect(paint(t)).toBe("none");
        continue;
      }
      expect(paint(t), t).toBe(`var(--${t})`);
      for (const b of blocks) expect(b, t).toMatch(new RegExp(`(^|[\\s;{])--${t}:`));
    }
  });

  it("are not Tailwind colours, so the colour guard rejects them as classes on any screen", () => {
    expect(css).not.toMatch(/--color-pic-/);
    const TOKENS = [...css.matchAll(/--color-([a-z-]+): var\(/g)].map((m) => m[1]);
    // built at run time: as literals they would trip the colour guard's own scan of src/ (color-scan.test.ts)
    for (const cls of [["bg", "pic-green"], ["text", "pic-red"], ["fill", "pic-green-soft"]].map(([p, t]) => `className="${p}-${t}"`)) {
      expect(findColorViolations(cls, TOKENS), cls).not.toEqual([]);
    }
  });

  it("are named nowhere in src/ outside the picture definitions", () => {
    const files = walk(path.join(process.cwd(), "src")).map((p) => path.relative(process.cwd(), p));
    expect(files.length).toBeGreaterThan(50);
    const hits = files.filter((f) => !ALLOWED.has(f) && /pic-(green|red)/.test(fs.readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
