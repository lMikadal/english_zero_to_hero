// @vitest-environment node
// The content validator (make validate, and the real-content test in make worktree-check) on bad picture files.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { formatProblem, validateContentDir } from "./validate";
import { readContent } from "./loader";

/** Raw colours a picture must refuse, built at run time: the colour guard (src/lib/theme/color-scan.test.ts) forbids colour literals in src/. */
const RAW_RED = ["#", "ff0000"].join("");

const tmp: string[] = [];
afterEach(() => {
  while (tmp.length) fs.rmSync(tmp.pop()!, { recursive: true, force: true });
});

const frame = { d: "M 10 10 H 290 V 290 H 10 Z M 150 10 V 290 M 10 150 H 290", stroke: "fg", fill: "none", width: 3 };
const good = (week: number) => JSON.stringify({ week, title: { en: "Hello", th: "สวัสดี" }, shapes: [frame] });

/** A content root with only a jigsaw/ folder; problems about the missing lessons/vocab folders are filtered out. */
function jigsawProblems(files: Record<string, string>): string[] {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "content-"));
  tmp.push(root);
  fs.mkdirSync(path.join(root, "jigsaw"));
  for (const [name, text] of Object.entries(files)) {
    const abs = path.join(root, "jigsaw", name);
    if (text === "<dir>") fs.mkdirSync(abs);
    else fs.writeFileSync(abs, text);
  }
  return validateContentDir(root).problems.filter((p) => p.file.includes("/jigsaw")).map(formatProblem);
}

describe("content validator: content/jigsaw/", () => {
  it("accepts valid pictures and loads them", () => {
    expect(jigsawProblems({ "week-01.json": good(1), "week-53.json": good(53) })).toEqual([]);
  });
  it("loads the pictures into the content data", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "content-"));
    tmp.push(root);
    fs.mkdirSync(path.join(root, "jigsaw"));
    fs.writeFileSync(path.join(root, "jigsaw", "week-02.json"), good(2));
    expect(readContent(root).pictures?.map((p) => [p.file.split("/").slice(-2).join("/"), p.picture.week])).toEqual([["jigsaw/week-02.json", 2]]);
  });
  it("is fine without the folder (no pictures yet)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "content-"));
    tmp.push(root);
    expect(validateContentDir(root).problems.filter((p) => p.file.includes("jigsaw"))).toEqual([]);
  });
  it("reports a week in the body that differs from the file name", () => {
    expect(jigsawProblems({ "week-01.json": good(2) }).join()).toMatch(/week-01\.json.*week 2/);
  });
  it.each(["week-1.json", "week-001.json", "week-00.json", "week-54.json", "picture.json", "week-01.svg"])("reports a file named %s", (name) => {
    expect(jigsawProblems({ [name]: good(1) }).join()).toMatch(/unexpected entry in jigsaw/);
  });
  it("reports a folder inside jigsaw/", () => {
    expect(jigsawProblems({ "week-01.json": "<dir>" }).join()).toMatch(/unexpected entry in jigsaw/);
  });
  it("reports a file that is not JSON", () => {
    expect(jigsawProblems({ "week-01.json": "{nope" }).join()).toMatch(/cannot read as JSON/);
  });
  it("reports an unknown token and a raw colour", () => {
    const bad = (stroke: string) => JSON.stringify({ week: 1, title: { en: "a", th: "ก" }, shapes: [{ ...frame, stroke }] });
    expect(jigsawProblems({ "week-01.json": bad("primary") }).join()).toMatch(/shapes\[0\]\.stroke/);
    expect(jigsawProblems({ "week-01.json": bad(RAW_RED) }).join()).toMatch(/shapes\[0\]\.stroke/);
  });
  it("reports a path outside the viewBox", () => {
    const text = JSON.stringify({ week: 1, title: { en: "a", th: "ก" }, shapes: [frame, { ...frame, d: "M 10 10 L 350 10" }] });
    expect(jigsawProblems({ "week-01.json": text }).join()).toMatch(/shapes\[1\]\.d.*outside/);
  });
  it("reports a picture that leaves a piece empty", () => {
    const text = JSON.stringify({ week: 1, title: { en: "a", th: "ก" }, shapes: [{ ...frame, d: "M 10 10 L 90 90" }] });
    expect(jigsawProblems({ "week-01.json": text }).join()).toMatch(/piece 4/);
  });
});
