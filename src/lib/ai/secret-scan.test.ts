// @vitest-environment node
// No Anthropic API key may ever be written into the repo: not in code, docs, the .env examples or test snapshots.
// The owner puts the real key in .env / .env.prod themself (git-ignored; this test never opens them).
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../../..");
// "sk-ant-" followed by key-like characters. A bare mention of the prefix (as in docs) is allowed.
const KEY_LIKE = /sk-ant-[A-Za-z0-9_-]{8,}/;
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", ".pnpm-store", "test-results", "playwright-report", "backups", "backups-stage", "data"]);

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}

/** The files that are checked: everything under src/, docs/, scripts/, e2e/, the .env*.example files, and every snapshot. */
function scannedFiles(): string[] {
  const envExamples = fs
    .readdirSync(root)
    .filter((f) => /^\.env.*\.example$/.test(f))
    .map((f) => path.join(root, f));
  const dirs = ["src", "docs", "scripts", "e2e", "evals"].flatMap((d) => walk(path.join(root, d)));
  const snapshots = walk(root).filter((f) => /(__snapshots__\/|\.snap$)/.test(f));
  return [...new Set([...envExamples, ...dirs, ...snapshots])];
}

describe("no API key in the repo", () => {
  it("the scan covers the .env examples and never opens a real env file", () => {
    const files = scannedFiles().map((f) => path.relative(root, f));
    expect(files).toContain(".env.example");
    expect(files).toContain(".env.prod.example");
    expect(files.filter((f) => /^\.env/.test(f) && !f.endsWith(".example"))).toEqual([]);
  });

  it("the pattern catches a key-like string and lets a bare prefix through", () => {
    expect(KEY_LIKE.test(["sk", "ant", "api03", "abcdefgh"].join("-"))).toBe(true);
    expect(KEY_LIKE.test("keys start with sk-ant- and are secret")).toBe(false);
  });

  it("no scanned file contains a key-like string", () => {
    const hits = scannedFiles().filter((f) => KEY_LIKE.test(fs.readFileSync(f, "utf8")));
    expect(hits.map((f) => path.relative(root, f))).toEqual([]);
  });
});
