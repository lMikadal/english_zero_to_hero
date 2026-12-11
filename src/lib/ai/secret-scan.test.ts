// @vitest-environment node
// No Anthropic API key may ever be written into the repo: not in code, docs, the .env examples or test snapshots.
// The owner puts the real key in .env / .env.prod themself (git-ignored; this test never opens them).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../../..");
// "sk-ant-" followed by key-like characters. A bare mention of the prefix (as in docs) is allowed.
const KEY_LIKE = /sk-ant-[A-Za-z0-9_-]{8,}/;
// git-ignored folders at the repo root (dependencies, build output, backups, local data); never skipped deeper down
const ROOT_SKIP = new Set(["node_modules", ".next", ".git", ".pnpm-store", "test-results", "playwright-report", "backups", "backups-stage", "data", "e2e-artifacts"]);
// root files a pasted dump could end up in
const ROOT_FILES = /^(Makefile|Dockerfile|docker-compose.*\.ya?ml|package\.json|README\.md|CLAUDE\.md|.*\.config\.(ts|mts|mjs|js)|vitest\.[a-z-]+\.ts|\.env.*\.example)$/;

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}

/**
 * The files that are checked: the root files above (never a real .env), everything under src/, docs/, scripts/, e2e/,
 * evals/, .github/ and docker/, and every snapshot anywhere outside the ignored root folders.
 */
function scannedFiles(base: string = root): string[] {
  const top = fs.readdirSync(base, { withFileTypes: true });
  const rootFiles = top.filter((e) => e.isFile() && ROOT_FILES.test(e.name)).map((e) => path.join(base, e.name));
  const dirs = ["src", "docs", "scripts", "e2e", "evals", ".github", "docker"].flatMap((d) => walk(path.join(base, d)));
  const snapshots = top
    .filter((e) => e.isDirectory() && !ROOT_SKIP.has(e.name))
    .flatMap((e) => walk(path.join(base, e.name)))
    .filter((f) => /(__snapshots__\/|\.snap$)/.test(f));
  return [...new Set([...rootFiles, ...dirs, ...snapshots])];
}

describe("no API key in the repo", () => {
  it("the scan covers the .env examples and never opens a real env file", () => {
    const files = scannedFiles().map((f) => path.relative(root, f));
    expect(files).toContain(".env.example");
    expect(files).toContain(".env.prod.example");
    expect(files.filter((f) => /^\.env/.test(f) && !f.endsWith(".example"))).toEqual([]);
  });

  it("also covers the root files a dump could be pasted into, and .github/", () => {
    const files = scannedFiles().map((f) => path.relative(root, f));
    for (const f of ["Makefile", "Dockerfile", "docker-compose.yml", "docker-compose.prod.yml", ".github/workflows/ci.yml", "vitest.config.mts", "vitest.setup.ts", "vitest.network-guard.ts"]) expect(files).toContain(f);
  });

  it("skips ignored folders only at the repo root: a folder named data or backups inside src/ is scanned", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "scan-"));
    try {
      for (const f of ["data/x.txt", "backups/x.txt", "node_modules/p/x.js", "src/data/x.ts", "src/backups/x.ts", "docs/data/x.md", "Makefile", ".env", ".env.prod"]) {
        fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
        fs.writeFileSync(path.join(tmp, f), "x");
      }
      const files = scannedFiles(tmp).map((f) => path.relative(tmp, f)).sort();
      expect(files).toEqual(["Makefile", "docs/data/x.md", "src/backups/x.ts", "src/data/x.ts"]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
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
