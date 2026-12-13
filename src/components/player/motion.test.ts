import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// ui-v3 step 1 (design/ui-v3/README.md "การเคลื่อนไหว"): the player's motion is CSS only, defined once in globals.css, and
// all of it sits inside `prefers-reduced-motion: no-preference`. Outside that block the classes carry no animation or
// transition, so with reduced motion the final state shows at once.
const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

/** The body of every `@media (prefers-reduced-motion: no-preference) { ... }` block (braces balanced). */
function motionBlocks(text: string): { inside: string; outside: string } {
  const head = /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{/g;
  let inside = "";
  let outside = "";
  let from = 0;
  for (let m = head.exec(text); m; m = head.exec(text)) {
    outside += text.slice(from, m.index);
    let depth = 1;
    let i = m.index + m[0].length;
    for (; i < text.length && depth > 0; i++) depth += text[i] === "{" ? 1 : text[i] === "}" ? -1 : 0;
    inside += text.slice(m.index + m[0].length, i - 1);
    from = i;
    head.lastIndex = i;
  }
  return { inside, outside: outside + text.slice(from) };
}

const rule = (text: string, selector: string) => new RegExp(`\\.${selector}\\s*\\{([^}]*)\\}`).exec(text)?.[1] ?? null;

describe("player motion in globals.css", () => {
  const { inside, outside } = motionBlocks(css);

  it("has a reduced-motion block", () => {
    expect(inside.length).toBeGreaterThan(0);
  });

  it.each([
    ["feedback-bar-in", /animation:\s*feedback-bar-in\s+220ms\b/],
    ["feedback-pop", /animation:\s*feedback-pop\s+320ms\b.*\b120ms\b/],
    ["progress-fill", /transition:\s*width\s+320ms\b/],
    ["leave-sheet-in", /animation:\s*feedback-bar-in\s+220ms\b/],
    // the jigsaw (src/components/rewards): one small reveal when a piece opens or a picture is solved
    ["jigsaw-reveal", /animation:\s*jigsaw-reveal\s+240ms\b/],
    ["score-ring-draw", /animation:\s*score-ring-draw\s+700ms\b.*\b150ms\b/],
  ])(".%s moves only when motion is allowed", (selector, declaration) => {
    const body = rule(inside, selector);
    expect(body, `.${selector} inside the media block`).not.toBeNull();
    expect(body).toMatch(declaration);
    // nowhere else: no second definition that would move under reduced motion
    expect(rule(outside, selector), `.${selector} outside the media block`).toBeNull();
  });

  it("the keyframes exist: the bar comes up from below, the ✓ grows into place", () => {
    expect(css).toMatch(/@keyframes\s+feedback-bar-in\s*\{\s*from\s*\{\s*transform:\s*translateY\(24px\)/);
    expect(css).toMatch(/@keyframes\s+feedback-pop\s*\{[^}]*transform:\s*scale\(/);
  });

  it("the score ring draws itself from empty (the ring's full length) to its final offset", () => {
    expect(css).toMatch(/@keyframes\s+score-ring-draw\s*\{\s*from\s*\{\s*stroke-dashoffset:\s*var\(--ring-len\)/);
  });
});
