// @vitest-environment node
// The `fetch` checker of docs/plans/login-plan.md F.2: every request the browser makes to the app's API goes through
// apiFetch (src/lib/api-client/api-fetch.ts), which adds the learner-claim header. A direct call of the global fetch
// anywhere in src/ (outside tests) fails this test unless the file is in ALLOWED below with its reason. Scans the source
// text like client-safe.test.ts; comments are ignored.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = path.resolve(import.meta.dirname, "../..");

/**
 * The only files that may use the global fetch (or the other ways to send a request), each with EXACTLY the uses it needs
 * and why. Adding one is a reviewed decision; a use beyond the list fails, and so does a listed use that is gone.
 */
const ALLOWED: Record<string, { uses: string[]; why: string }> = {
  "lib/api-client/api-fetch.ts": { uses: ["fetch("], why: "the helper: adds the claim, then calls the browser's fetch" },
  // the type of the worker's own scope: `fetch(input, init)` is a declaration, not a call; the worker passes the page's
  // requests through unchanged (headers included) and never handles /api/ (strategy.ts)
  "lib/sw/worker.ts": { uses: ["fetch("], why: "service worker scope type" },
  // server only (the Anthropic SDK client): a test may inject a fetch; never in a browser bundle (client-safe.test.ts)
  "lib/ai/client.ts": { uses: ["fetch", "fetch", "fetch"], why: "server: injected fetch for the Claude SDK in tests" },
};

/** Source text without comments (block and line) and with the inside of every string blanked (quotes kept). */
export function stripComments(text: string): string {
  let out = "";
  let i = 0;
  let quote: string | null = null;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (quote) {
      if (c === "\\") {
        out += "  ";
        i += 2;
        continue;
      }
      if (c === quote) {
        quote = null;
        out += c;
      } else out += c === "\n" ? "\n" : " ";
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

/**
 * Every way code could send a request without apiFetch: a call of the global fetch, any other reference to it (assigned,
 * passed, destructured, `.bind`), `globalThis.` / `window.` / `self.fetch`, `new Request(`, `sendBeacon`, `XMLHttpRequest`,
 * `EventSource`. Not: a method or property named fetch (`sw.fetch(`, `options.fetch`, a `fetch:` / `fetch?:` key).
 */
export function globalFetchUses(text: string): string[] {
  const code = stripComments(text);
  const found: string[] = [];
  const patterns = [
    /\b(?:globalThis|window|self)\s*\.\s*fetch\b/g,
    /(?<![\w$.])fetch\b(?![\w$])(?!\s*\??:)(\s*\()?/g,
    /\bnew\s+Request\s*\(/g,
    /\bsendBeacon\b/g,
    /\bXMLHttpRequest\b/g,
    /\bEventSource\b/g,
  ];
  for (const re of patterns) for (const m of code.matchAll(re)) found.push(m[0].replace(/\s+/g, ""));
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
  it("finds the patterns it must find, and not comments, strings or method calls", () => {
    expect(globalFetchUses(`fetch("/api/x", {})`)).toEqual(["fetch("]);
    expect(globalFetchUses(`const r = await fetch(API.attempts, init)`)).toEqual(["fetch("]);
    expect(globalFetchUses(`(url, init) => fetch(url, init)`)).toEqual(["fetch("]);
    expect(globalFetchUses(`globalThis.fetch(url)`)).toEqual(["globalThis.fetch"]);
    expect(globalFetchUses(`window.fetch(url)`)).toEqual(["window.fetch"]);
    expect(globalFetchUses(`const f = self.fetch;`)).toEqual(["self.fetch"]);
    expect(globalFetchUses(`const f = fetch;`)).toEqual(["fetch"]);
    expect(globalFetchUses(`const send = fetch.bind(window);`)).toEqual(["fetch"]);
    expect(globalFetchUses(`createSink({ fetch })`)).toEqual(["fetch"]);
    expect(globalFetchUses(`const { fetch } = globalThis;`)).toEqual(["fetch"]);
    expect(globalFetchUses(`useState(() => fetch)`)).toEqual(["fetch"]);
    expect(globalFetchUses(`await apiFetch(new Request("/api/x"))`)).toEqual(["newRequest("]);
    expect(globalFetchUses(`navigator.sendBeacon("/api/x", body)`)).toEqual(["sendBeacon"]);
    expect(globalFetchUses(`const x = new XMLHttpRequest();`)).toEqual(["XMLHttpRequest"]);
    expect(globalFetchUses(`new EventSource("/api/x")`)).toEqual(["EventSource"]);
    expect(globalFetchUses(`// fetch("/api/x")\n/* fetch(x) */ ok()`)).toEqual([]);
    expect(globalFetchUses(`throw new TypeError("Failed to fetch"); addEventListener("fetch", f)`)).toEqual([]);
    expect(globalFetchUses(`sw.fetch(req); options.fetch(url); prefetch(x); apiFetch(url); fetchAndStore(e)`)).toEqual([]);
    expect(globalFetchUses(`type O = { fetch?: SinkFetch; fetch: F }; const o = { fetch: f }`)).toEqual([]);
    expect(globalFetchUses(`const s = "https://x.example/" + y; fetch(s)`)).toEqual(["fetch("]); // "//" inside a string is not a comment
  });

  it("every file in ALLOWED exists and uses exactly what is listed (no more, and no stale exception)", () => {
    for (const [rel, { uses }] of Object.entries(ALLOWED)) {
      const file = path.join(src, rel);
      expect(fs.existsSync(file), rel).toBe(true);
      expect(globalFetchUses(fs.readFileSync(file, "utf8")).sort(), rel).toEqual([...uses].sort());
    }
  });

  it("no source file outside ALLOWED sends a request any other way: API calls go through apiFetch (learner-claim)", () => {
    const offenders = sourceFiles(src)
      .map((f) => path.relative(src, f).split(path.sep).join("/"))
      .filter((rel) => !(rel in ALLOWED))
      .map((rel) => ({ rel, uses: globalFetchUses(fs.readFileSync(path.join(src, rel), "utf8")) }))
      .filter((o) => o.uses.length > 0);
    expect(offenders).toEqual([]);
  });
});
