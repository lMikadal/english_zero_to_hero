// @vitest-environment node
// src/lib/ai/client.ts is the only file that loads the Claude SDK at runtime (docs/plans/ai-plan.md 3.1): everything
// else depends on the ClaudePort interface. `import type` is allowed anywhere (it is erased at build time), so port.ts
// can use the SDK's own message types instead of redefining them.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = path.resolve(import.meta.dirname, "../..");
const ALLOWED = new Set(["lib/ai/client.ts"]);

function files(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, out);
    else if (/\.(ts|tsx|mts|js|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

/** Runtime imports of the SDK in `code` (static, re-export, side-effect, dynamic, require). Type-only ones are skipped. */
function runtimeSdkImports(code: string): string[] {
  const out: string[] = [];
  const re = /\b(import|export)\s+(type\s+)?([^"';]*?)\s*from\s*["'](@anthropic-ai\/sdk[^"']*)["']|\bimport\s*["'](@anthropic-ai\/sdk[^"']*)["']|\bimport\s*\(\s*["'](@anthropic-ai\/sdk[^"']*)["']\s*\)|\brequire\s*\(\s*["'](@anthropic-ai\/sdk[^"']*)["']\s*\)/g;
  for (const m of code.matchAll(re)) {
    if (m[4] !== undefined) {
      const typeOnly = Boolean(m[2]) || /^\{\s*(type\s+[^,}]+,?\s*)+\}$/.test(m[3]);
      if (!typeOnly) out.push(m[4]);
    } else out.push(m[5] ?? m[6] ?? m[7]);
  }
  return out;
}

describe("the Claude SDK is loaded only by lib/ai/client.ts", () => {
  it("no other source file imports it at runtime (tests excluded)", () => {
    const offenders = files(src)
      .map((f) => path.relative(src, f))
      .filter((rel) => !/\.test\.tsx?$/.test(rel) && !ALLOWED.has(rel))
      .filter((rel) => runtimeSdkImports(fs.readFileSync(path.join(src, rel), "utf8")).length > 0);
    expect(offenders).toEqual([]);
  });

  it("client.ts does import it (the check is looking at the right thing)", () => {
    expect(runtimeSdkImports(fs.readFileSync(path.join(src, "lib/ai/client.ts"), "utf8"))).toContain("@anthropic-ai/sdk");
  });

  it("the matcher flags runtime imports and lets type-only ones through", () => {
    expect(
      runtimeSdkImports(
        [
          'import Anthropic from "@anthropic-ai/sdk";',
          'import { APIError } from "@anthropic-ai/sdk/core/error";',
          'export { x } from "@anthropic-ai/sdk";',
          'const m = await import("@anthropic-ai/sdk");',
          'const r = require("@anthropic-ai/sdk");',
          'import "@anthropic-ai/sdk/shims";',
        ].join("\n"),
      ),
    ).toEqual(["@anthropic-ai/sdk", "@anthropic-ai/sdk/core/error", "@anthropic-ai/sdk", "@anthropic-ai/sdk", "@anthropic-ai/sdk", "@anthropic-ai/sdk/shims"]);
    expect(
      runtimeSdkImports(['import type Anthropic from "@anthropic-ai/sdk";', 'import { type MessageParam } from "@anthropic-ai/sdk/resources";', 'export type { X } from "@anthropic-ai/sdk";'].join("\n")),
    ).toEqual([]);
  });
});
