// The machine check of docs/plans/login-plan.md E "หน้าต้องไม่กลืน": a server page or layout that catches an error must
// hand it to rethrowIfSignedOut() or loadErrorScreen() (src/lib/server/page-errors.tsx) inside that very handler, so a
// learner whose session ended is sent to /login instead of seeing "cannot reach the database", and Next's own redirect /
// not-found signals thrown inside a try are never swallowed. The database screen itself may only come from that helper.
// Read with the TypeScript parser: comments and strings never count. Client components ("use client") are not server
// code and are skipped.
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const APP = path.join(process.cwd(), "src/app");
const HELPERS = /\b(rethrowIfSignedOut|loadErrorScreen)\s*\(/;

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

const isClient = (src: ts.SourceFile) => {
  const first = src.statements[0];
  return !!first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === "use client";
};

/** Every catch handler in a file that does not call one of the helpers: `catch (e) {}`, `catch {}` and `.catch(fn)`. */
export function unguardedCatches(file: string, text: string): string[] {
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  if (isClient(src)) return [];
  const bad: string[] = [];
  const line = (n: ts.Node) => src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1;
  const calls = (n: ts.Node) => {
    let found = false;
    const visit = (m: ts.Node) => {
      if (found) return;
      if (ts.isCallExpression(m) && ts.isIdentifier(m.expression) && HELPERS.test(`${m.expression.text}(`)) found = true;
      else ts.forEachChild(m, visit);
    };
    visit(n);
    return found;
  };
  const visit = (n: ts.Node) => {
    if (ts.isCatchClause(n) && !calls(n.block)) bad.push(`${path.relative(process.cwd(), file)}:${line(n)} catch`);
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "catch") {
      const handler = n.arguments[0];
      if (!handler || !calls(handler)) bad.push(`${path.relative(process.cwd(), file)}:${line(n)} .catch(`);
    }
    // .then(ok, err): the second argument is a catch handler too
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "then" && n.arguments.length >= 2) {
      if (!calls(n.arguments[1])) bad.push(`${path.relative(process.cwd(), file)}:${line(n)} .then(, err)`);
    }
    // Promise.allSettled turns every rejection into a value: it cannot be guarded per handler, so it is not used here
    if (ts.isPropertyAccessExpression(n) && n.name.text === "allSettled") bad.push(`${path.relative(process.cwd(), file)}:${line(n)} allSettled`);
    ts.forEachChild(n, visit);
  };
  visit(src);
  return bad;
}

const appFiles = walk(APP).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f));

/** The server loaders under src/lib/server that server pages and layouts (not API routes) import: their catches run inside a page. */
export function pageLoaders(): string[] {
  const out = new Set<string>();
  for (const f of appFiles) {
    if (path.basename(f).startsWith("route.")) continue;
    const text = fs.readFileSync(f, "utf8");
    if (/^\s*["']use client["']/.test(text)) continue;
    for (const m of text.matchAll(/from "@\/lib\/server\/([\w-]+)"/g)) {
      for (const ext of [".ts", ".tsx"]) {
        const file = path.join(process.cwd(), "src/lib/server", m[1] + ext);
        if (fs.existsSync(file)) out.add(file);
      }
    }
  }
  return [...out].sort();
}

const files = [...appFiles, ...pageLoaders()];

describe("pages and layouts never swallow 'not signed in'", () => {
  it("every catch in server code under src/app calls rethrowIfSignedOut or loadErrorScreen", () => {
    const bad = files.flatMap((f) => unguardedCatches(f, fs.readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });

  it("the server loaders pages import are checked too (review 2026-12-14)", () => {
    const loaders = pageLoaders().map((f) => path.relative(process.cwd(), f));
    for (const f of ["src/lib/server/current-user.ts", "src/lib/server/drill-session.ts", "src/lib/server/practice-set.ts", "src/lib/server/rewards-page.ts"]) {
      expect(loaders).toContain(f);
    }
    expect(loaders.some((f) => f.endsWith("-handler.ts"))).toBe(false); // API handlers are behind runJsonRoute, not pages
  });

  it("the checker also catches .then(ok, err) and Promise.allSettled", () => {
    const f = path.join(APP, "x/page.tsx");
    expect(unguardedCatches(f, `const x = p.then((v) => v, (e) => null);`)).toHaveLength(1);
    expect(unguardedCatches(f, `const x = p.then((v) => v, (e) => { rethrowIfSignedOut(e); return null; });`)).toHaveLength(0);
    expect(unguardedCatches(f, `const x = p.then((v) => v);`)).toHaveLength(0);
    expect(unguardedCatches(f, `const r = await Promise.allSettled([a(), b()]);`)).toHaveLength(1);
  });

  it("<DbErrorScreen> is rendered only by the helper (src/lib/server/page-errors.tsx), never by a page itself", () => {
    const direct = appFiles.filter((f) => /<DbErrorScreen\b/.test(fs.readFileSync(f, "utf8"))).map((f) => path.relative(process.cwd(), f));
    expect(direct).toEqual([]);
  });

  it("the checker itself catches the three shapes and accepts the helpers", () => {
    const f = path.join(APP, "x/page.tsx");
    expect(unguardedCatches(f, `export default async function P() { try { await a(); } catch (e) { return <DbErrorScreen retryHref="/" />; } }`)).toHaveLength(1);
    expect(unguardedCatches(f, `function g() { try { a(); } catch { return null; } }`)).toHaveLength(1);
    expect(unguardedCatches(f, `const x = p.catch((e) => null);`)).toHaveLength(1);
    expect(unguardedCatches(f, `const x = p.catch();`)).toHaveLength(1);
    expect(unguardedCatches(f, `// catch (e) {}\nconst s = "catch (e) {}";`)).toHaveLength(0);
    expect(unguardedCatches(f, `try { a(); } catch (e) { rethrowIfSignedOut(e); log(e); }`)).toHaveLength(0);
    expect(unguardedCatches(f, `try { a(); } catch (e) { return loadErrorScreen(e, "/"); }`)).toHaveLength(0);
    expect(unguardedCatches(f, `const x = p.catch((e: unknown) => { rethrowIfSignedOut(e); return null; });`)).toHaveLength(0);
    expect(unguardedCatches(f, `"use client";\ntry { a(); } catch { b(); }`)).toHaveLength(0);
  });
});
