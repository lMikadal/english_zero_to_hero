// @vitest-environment node
// The `fetch` checker of docs/plans/login-plan.md F.2: every request the browser makes to the app's API goes through
// apiFetch (src/lib/api-client/api-fetch.ts), which adds the learner-claim header. A direct call of the global fetch
// anywhere in src/ (outside tests) fails this test unless the file is in ALLOWED below with its reason. Scans the source
// text like client-safe.test.ts; comments are ignored.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = path.resolve(import.meta.dirname, "../..");

/** The only files that may call the global fetch, each with why. Adding one is a reviewed decision. */
const ALLOWED: Record<string, string> = {
  // the helper itself: adds the claim, then calls the browser's fetch
  "lib/api-client/api-fetch.ts": "the helper",
  // the service worker's type of its own global scope (`fetch(input, init)` is a declaration, not a call); the worker passes
  // the page's requests through unchanged (headers included) and never handles /api/ (strategy.ts)
  "lib/sw/worker.ts": "service worker scope type",
};

/** Source text without comments (block and line), keeping strings. Good enough for this codebase's style. */
export function stripComments(text: string): string {
  let out = "";
  let i = 0;
  let quote: string | null = null;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (quote) {
      out += c;
      if (c === "\\") {
        out += next ?? "";
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i += 1;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      out += c;
      i += 1;
      continue;
    }
    if (c === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i += 1;
      continue;
    }
    if (c === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 2;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

/** Calls of the global fetch: `fetch(` not after `.` or a name character, and any `globalThis.` / `window.` / `self.fetch`. */
export function globalFetchUses(text: string): string[] {
  const code = stripComments(text);
  const found: string[] = [];
  for (const m of code.matchAll(/(?<![\w$.])fetch\s*\(|\b(?:globalThis|window|self)\s*\.\s*fetch\b/g)) found.push(m[0]);
  return found;
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return /\.(ts|tsx)$/.test(e.name) && !/\.(test|int\.test)\.(ts|tsx)$/.test(e.name) && !e.name.startsWith("test-") ? [p] : [];
  });
}

describe("the fetch checker", () => {
  it("finds the patterns it must find, and not comments or method calls", () => {
    expect(globalFetchUses(`fetch("/api/x", {})`)).toHaveLength(1);
    expect(globalFetchUses(`const r = await fetch(API.attempts, init)`)).toHaveLength(1);
    expect(globalFetchUses(`(url, init) => fetch(url, init)`)).toHaveLength(1);
    expect(globalFetchUses(`globalThis.fetch(url)`)).toHaveLength(1);
    expect(globalFetchUses(`window.fetch(url)`)).toHaveLength(1);
    expect(globalFetchUses(`const f = self.fetch;`)).toHaveLength(1);
    expect(globalFetchUses(`// fetch("/api/x")\n/* fetch(x) */ ok()`)).toEqual([]);
    expect(globalFetchUses(`sw.fetch(req); options.fetch(url); prefetch(x); apiFetch(url)`)).toEqual([]);
    expect(globalFetchUses(`const s = "https://x.example/" + y; fetch(s)`)).toHaveLength(1); // "//" inside a string is not a comment
  });

  it("every file in ALLOWED exists and still needs to be there (no stale exceptions)", () => {
    for (const rel of Object.keys(ALLOWED)) {
      const file = path.join(src, rel);
      expect(fs.existsSync(file), rel).toBe(true);
      expect(globalFetchUses(fs.readFileSync(file, "utf8")).length, rel).toBeGreaterThan(0);
    }
  });

  it("no source file outside ALLOWED calls the global fetch: API calls go through apiFetch (learner-claim)", () => {
    const offenders = sourceFiles(src)
      .map((f) => path.relative(src, f).split(path.sep).join("/"))
      .filter((rel) => !(rel in ALLOWED))
      .filter((rel) => globalFetchUses(fs.readFileSync(path.join(src, rel), "utf8")).length > 0);
    expect(offenders).toEqual([]);
  });
});
