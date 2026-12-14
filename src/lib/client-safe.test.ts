// @vitest-environment node
// Guards the client/server split: these files are bundled into the browser, so they (and everything they import
// at runtime) must not reach node:*, the database, the content loader or other server-only modules.
// `import type` is erased at build time and is ignored.
import fs from "node:fs";
import { builtinModules } from "node:module";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const src = path.resolve(import.meta.dirname, "..");
const CLIENT_SAFE = [
  "lib/answers/normalize.ts",
  "lib/answers/grade.ts",
  "lib/attempts/contract.ts",
  "lib/attempts/derive.ts",
  "lib/attempts/unlock.ts",
  "lib/offline/sink.ts",
  "lib/offline/http-sink.ts",
  // the learner of the page and the one API fetch (login plan F.2), and the worker purge: all run in the browser
  "lib/api-client/learner.ts",
  "lib/api-client/api-fetch.ts",
  "lib/sw/purge.ts",
  "lib/practice/replay.ts",
  "lib/practice/set.ts",
  "components/player/PracticeSetPlayer.tsx",
  // the checkpoint gate and scorer are pure: the player and the pages share them with the server
  "lib/checkpoints/gate.ts",
  "lib/checkpoints/score.ts",
  "lib/checkpoints/retake.ts",
  // vocabulary review: the scheduler runs in the browser for the interval under each button
  "lib/srs/config.ts",
  "lib/srs/contract.ts",
  "lib/srs/scheduler.ts",
  "lib/srs/zone.ts",
  "lib/srs/format.ts",
  "lib/srs/queue.ts",
  "lib/srs/initial.ts",
  "lib/srs/simulate.ts",
  // the review screen is bundled into the browser: the card loader and the queries must not leak into it
  "components/review/ReviewApp.tsx",
  "components/review/ReviewSession.tsx",
  "components/exercises/ui/radio.ts",
  "components/exercises/ui/tone.ts",
  "lib/audio/source.ts",
  "lib/audio/context.tsx",
  "components/exercises/types.ts",
  // the real client entry points: a server import anywhere in the player tree is caught
  "components/player/DayPlayer.tsx",
  "components/player/CompletionScreen.tsx",
  "components/exercises/registry.tsx",
  // the checkpoint screens run in the browser: the queries and the content loader must not reach them
  "components/checkpoint/CheckpointApp.tsx",
  "components/checkpoint/view.ts",
  // the word bank is filtered in the browser: its list and logic must not pull in the loader
  "components/words/WordBankList.tsx",
  "components/words/WordListen.tsx",
  // Record & Compare runs only in the browser (the recording never leaves it)
  "lib/recording/state.ts",
  "lib/recording/mime.ts",
  "lib/recording/use-recorder.ts",
  "lib/recording/playback-scope.tsx",
  "components/recording/RecordCompare.tsx",
  "lib/words/bank.ts",
  "lib/words/filters.ts",
  "lib/words/topics.ts",
  "lib/words/forms.ts",
  "lib/words/next-review.ts",
  // the weakness drills: the player and its end screens (the retest verdict uses the same pass rule as the server)
  "components/drill/DrillApp.tsx",
  "components/drill/view.ts",
  // points, level and jigsaw rules: the home page, the rewards page and the offline queue share them with the server
  "lib/rewards/config.ts",
  "lib/rewards/level.ts",
  "lib/rewards/pictures.ts",
  "lib/rewards/guess.ts",
  "lib/rewards/contract.ts",
  // the AI writing check: the exercise screens (PR 6) share the request schema and the error codes with the route
  "lib/writing-feedback/contract.ts",
  // the AI conversation (PR 8's chat step shares the request schema, the bounds and the error codes with the route)
  "lib/conversation/contract.ts",
];

const BUILTINS = new Set(builtinModules.filter((m) => !m.startsWith("_")).flatMap((m) => [m, m.replace(/\/.*$/, "")]));
const FORBIDDEN_PACKAGES = new Set(["next/headers", "next/server", "server-only", "pg", "postgres", "drizzle-orm", "drizzle-kit"]);
// lib/progress is server-side except its pure date and config helpers (dates.ts -> config.ts -> sources.ts -> types.ts),
// which the review queue needs for "today" in the learner's time zone, and the pure weakness / retest rules
// (drills.ts -> weakness.ts -> score.ts), which the retest end screen needs for its pass / fail verdict.
// lib/ai/config.ts reads the API key from the environment and lib/ai/client.ts (later) is the only caller of the Claude API:
// both stay on the server (docs/plans/ai-plan.md)
const FORBIDDEN_SRC = [/^lib\/ai\/(config|client|budget|ledger|rate-limit|spend-summary)$/, /^(lib\/)?db(\/|$)/, /^lib\/content\/(loader|repo|validate|cli)$/, /^lib\/server(\/|$)/, /^lib\/progress(\/(?!(dates|config|sources|types|drills|weakness|score)$)|$)/];

/** Runtime import specifiers: static imports, re-exports and dynamic imports. Type-only ones are skipped. */
function runtimeSpecifiers(code: string): string[] {
  const out: string[] = [];
  const re = /(?:^|[\n;])\s*(import|export)\s+(type\s+)?([^"';]*?)\s*from\s*["']([^"']+)["']|(?:^|[\n;])\s*import\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;
  for (const m of code.matchAll(re)) {
    if (m[4] !== undefined) {
      const typeOnly = Boolean(m[2]) || /^\{\s*(type\s+[^,}]+,?\s*)+\}$/.test(m[3]);
      if (!typeOnly) out.push(m[4]);
    } else out.push(m[5] ?? m[6] ?? m[7]);
  }
  return out;
}

const CANDIDATES = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];
function resolveLocal(root: string, from: string, spec: string): { rel: string; abs: string } | undefined {
  const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? path.posix.normalize(path.posix.join(path.posix.dirname(from), spec)) : undefined;
  if (base === undefined) return undefined;
  for (const c of CANDIDATES) {
    const abs = path.join(root, base + c);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return { rel: base + c, abs };
  }
  return { rel: base, abs: path.join(root, base) };
}

function isForbidden(spec: string, resolvedRel: string | undefined): boolean {
  if (spec.startsWith("node:") || BUILTINS.has(spec) || BUILTINS.has(spec.replace(/\/.*$/, ""))) return true;
  if (FORBIDDEN_PACKAGES.has(spec)) return true;
  if (resolvedRel === undefined) return false;
  const noExt = resolvedRel.replace(/(\/index)?\.tsx?$/, "");
  return FORBIDDEN_SRC.some((re) => re.test(noExt));
}

/** Every forbidden import reachable at runtime from `entries` (paths relative to `root`), as `file -> spec`. */
function findViolations(root: string, entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const found: string[] = [];
  const visit = (rel: string) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) {
      found.push(`${rel} -> (file does not exist)`);
      return;
    }
    for (const spec of runtimeSpecifiers(fs.readFileSync(abs, "utf8"))) {
      const local = resolveLocal(root, rel, spec);
      if (isForbidden(spec, local?.rel)) found.push(`${rel} -> ${spec}`);
      else if (local) visit(local.rel);
    }
  };
  entries.forEach(visit);
  return found;
}

describe("client-safe files (and everything they import)", () => {
  it.each(CLIENT_SAFE)("%s reaches nothing server-only", (file) => {
    expect(findViolations(src, [file])).toEqual([]);
  });
});

/** Every source file under `root` whose first statement is "use client" (tests excluded), relative to `root`. */
function useClientFiles(root: string): string[] {
  const out: string[] = [];
  const visit = (rel: string) => {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) visit(r);
      else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && FIRST_USE_CLIENT.test(fs.readFileSync(path.join(root, r), "utf8"))) out.push(r);
    }
  };
  visit("");
  return out.sort();
}
// "use client" as the first statement: only comments and blank lines may come before it
const FIRST_USE_CLIENT = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use client["']/;

describe("every \"use client\" file (found by scanning, no list to keep up to date)", () => {
  const files = useClientFiles(src);
  it("finds the client components", () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files).toContain("components/player/DayPlayer.tsx");
  });
  it.each(files)("%s reaches nothing server-only", (file) => {
    expect(findViolations(src, [file])).toEqual([]);
  });
});

describe("the checker itself", () => {
  const dirs: string[] = [];
  afterEach(() => {
    while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true });
  });
  const project = (files: Record<string, string>) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cs-"));
    dirs.push(root);
    for (const [f, code] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
      fs.writeFileSync(path.join(root, f), code);
    }
    return root;
  };

  it("flags direct forbidden imports", () => {
    const root = project({
      "a.ts": [
        'import fs from "node:fs";', 'import { readFile } from "fs/promises";', 'import { randomUUID } from "crypto";',
        'import u from "util";', 'import p from "path";', 'import o from "os";', 'import c from "child_process";',
        'import { cookies } from "next/headers";', 'import { db } from "@/db";', 'import s from "@/db/schema";',
        'import l from "@/lib/content/loader";', 'import r from "@/lib/content/repo";', 'import "server-only";',
      ].join("\n"),
    });
    expect(findViolations(root, ["a.ts"]).map((v) => v.split(" -> ")[1])).toEqual([
      "node:fs", "fs/promises", "crypto", "util", "path", "os", "child_process", "next/headers", "@/db", "@/db/schema",
      "@/lib/content/loader", "@/lib/content/repo", "server-only",
    ]);
  });
  it("walks relative and alias imports recursively", () => {
    const root = project({
      "lib/a.ts": 'import { b } from "./b";\nexport const a = b;',
      "lib/b.ts": 'import { c } from "@/lib/deep/c";\nexport const b = c;',
      "lib/deep/c.ts": 'import fs from "node:fs";\nexport const c = fs;',
    });
    expect(findViolations(root, ["lib/a.ts"])).toEqual(["lib/deep/c.ts -> node:fs"]);
  });
  it("follows re-exports and index files, and flags dynamic imports", () => {
    const root = project({
      "a.ts": 'export * from "./x";\nexport { y } from "./y";\nconst z = await import("node:fs");',
      "x/index.ts": 'import { db } from "../db/client";\nexport const x = db;',
      "y.ts": 'export const y = require("os");',
      "db/client.ts": "export const db = 1;",
    });
    expect(findViolations(root, ["a.ts"]).sort()).toEqual(["a.ts -> node:fs", "x/index.ts -> ../db/client", "y.ts -> os"]);
  });
  it("ignores type-only imports and allows ordinary packages", () => {
    const root = project({
      "a.ts": 'import type { X } from "@/db/schema";\nimport { type Y } from "@/db/schema";\nexport type { Z } from "node:fs";\nimport { z } from "zod";\nimport React from "react";\nexport const a = 1;',
    });
    expect(findViolations(root, ["a.ts"])).toEqual([]);
  });
  it("reports a missing entry file instead of passing silently", () => {
    expect(findViolations(project({}), ["nope.ts"])).toEqual(["nope.ts -> (file does not exist)"]);
  });
  it("lets the pure progress helpers through but still flags the rest of lib/progress", () => {
    const root = project({
      "lib/progress/dates.ts": "export const a = 1;", "lib/progress/config.ts": "export const a = 1;",
      "lib/progress/sources.ts": "export const a = 1;", "lib/progress/types.ts": "export const a = 1;",
      "a.ts": [
        'import "@/lib/progress/dates";', 'import "@/lib/progress/config";', 'import "@/lib/progress/sources";', 'import "@/lib/progress/types";',
        'import "@/lib/progress/vocab";', 'import "@/lib/progress/streak";', 'import "@/lib/progress";', 'import "@/lib/progress/index";',
      ].join("\n"),
    });
    expect(findViolations(root, ["a.ts"]).map((v) => v.split(" -> ")[1])).toEqual([
      "@/lib/progress/vocab", "@/lib/progress/streak", "@/lib/progress", "@/lib/progress/index",
    ]);
  });
  it("the real src/lib/ai/client.ts is caught when a \"use client\" file imports it", () => {
    expect(fs.existsSync(path.join(src, "lib/ai/client.ts"))).toBe(true);
    const root = project({
      "components/Bad.tsx": '"use client";\nimport { getClaudePort } from "@/lib/ai/client";\nexport const B = getClaudePort;',
    });
    fs.mkdirSync(path.join(root, "lib/ai"), { recursive: true });
    fs.copyFileSync(path.join(src, "lib/ai/client.ts"), path.join(root, "lib/ai/client.ts"));
    expect(findViolations(root, useClientFiles(root))).toContain("components/Bad.tsx -> @/lib/ai/client");
  });
  it("flags the AI config and the AI client (they hold the API key)", () => {
    const root = project({
      "lib/ai/config.ts": "export const a = 1;", "lib/ai/client.ts": "export const a = 1;", "lib/ai/status.ts": "export const a = 1;",
      "a.ts": ['import "@/lib/ai/config";', 'import "./lib/ai/client";', 'import "@/lib/ai/status";'].join("\n"),
    });
    expect(findViolations(root, ["a.ts"]).map((v) => v.split(" -> ")[1])).toEqual(["@/lib/ai/config", "./lib/ai/client"]);
  });
  it("finds \"use client\" files on its own, so a new one importing the AI config is caught without a list", () => {
    const root = project({
      "lib/ai/config.ts": "export const a = 1;",
      "components/New.tsx": '// a comment first\n"use client";\nimport { a } from "@/lib/ai/config";\nexport const N = a;',
      "components/Server.tsx": 'import { a } from "@/lib/ai/config";\nexport const S = a;',
      "components/Late.tsx": 'const x = 1;\n"use client";\nexport const L = x;',
      "components/New.test.tsx": '"use client";\nimport "@/lib/ai/config";',
    });
    expect(useClientFiles(root)).toEqual(["components/New.tsx"]);
    expect(findViolations(root, useClientFiles(root))).toEqual(["components/New.tsx -> @/lib/ai/config"]);
  });
  it("keeps repo.ts out of the client-safe list", () => {
    expect(CLIENT_SAFE).not.toContain("lib/content/repo.ts");
  });
});
