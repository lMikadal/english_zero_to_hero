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
const good = (n: number, word: string, fromDay = 1) => JSON.stringify({ n, word, meaningTh: "แมว", fromDay, shapes: [frame] });

/**
 * A content root with only a jigsaw/ folder; problems about the missing lessons/vocab folders are filtered out, and so are
 * the "is the word taught on fromDay" problems (rule jigsaw-lesson: there are no lessons here; rules/jigsaw.test.ts tests it).
 */
function jigsawProblems(files: Record<string, string>): string[] {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "content-"));
  tmp.push(root);
  fs.mkdirSync(path.join(root, "jigsaw"));
  for (const [name, text] of Object.entries(files)) {
    const abs = path.join(root, "jigsaw", name);
    if (text === "<dir>") fs.mkdirSync(abs);
    else fs.writeFileSync(abs, text);
  }
  return validateContentDir(root).problems.filter((p) => p.file.includes("/jigsaw") && p.rule !== "jigsaw-lesson").map(formatProblem);
}

describe("content validator: content/jigsaw/", () => {
  it("accepts valid pictures and loads them", () => {
    expect(jigsawProblems({ "001-cat.json": good(1, "cat"), "002-ice-cream.json": good(2, "ice cream", 3), "003-t-shirt.json": good(3, "t-shirt", 3) })).toEqual([]);
  });
  it("loads the pictures into the content data", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "content-"));
    tmp.push(root);
    fs.mkdirSync(path.join(root, "jigsaw"));
    fs.writeFileSync(path.join(root, "jigsaw", "001-cat.json"), good(1, "cat"));
    expect(readContent(root).pictures?.map((p) => [p.file.split("/").slice(-2).join("/"), p.picture.n, p.picture.word])).toEqual([["jigsaw/001-cat.json", 1, "cat"]]);
  });
  it("is fine without the folder (no pictures yet)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "content-"));
    tmp.push(root);
    expect(validateContentDir(root).problems.filter((p) => p.file.includes("jigsaw"))).toEqual([]);
  });
  it("reports an n in the body that differs from the file name", () => {
    expect(jigsawProblems({ "001-cat.json": good(2, "cat") }).join()).toMatch(/001-cat\.json.*n 2/);
  });
  it("reports a word in the body that differs from the file name (spaces are hyphens in the name)", () => {
    expect(jigsawProblems({ "001-cat.json": good(1, "dog") }).join()).toMatch(/001-cat\.json.*"dog"/);
    expect(jigsawProblems({ "001-ice cream.json": good(1, "ice cream") }).join()).toMatch(/unexpected entry in jigsaw/);
    expect(jigsawProblems({ "001-icecream.json": good(1, "ice cream") }).join()).toMatch(/"ice cream"/);
  });
  it.each(["1-cat.json", "01-cat.json", "0001-cat.json", "000-cat.json", "001.json", "001-Cat.json", "001-cat.svg", "week-01.json", "picture.json"])("reports a file named %s", (name) => {
    expect(jigsawProblems({ [name]: good(1, "cat") }).join()).toMatch(/unexpected entry in jigsaw/);
  });
  it("reports a folder inside jigsaw/", () => {
    expect(jigsawProblems({ "001-cat.json": "<dir>" }).join()).toMatch(/unexpected entry in jigsaw/);
  });
  it("reports a file that is not JSON", () => {
    expect(jigsawProblems({ "001-cat.json": "{nope" }).join()).toMatch(/cannot read as JSON/);
  });
  it("reports an unknown token and a raw colour", () => {
    const bad = (stroke: string) => JSON.stringify({ ...JSON.parse(good(1, "cat")), shapes: [{ ...frame, stroke }] });
    expect(jigsawProblems({ "001-cat.json": bad("primary") }).join()).toMatch(/shapes\[0\]\.stroke/);
    expect(jigsawProblems({ "001-cat.json": bad(RAW_RED) }).join()).toMatch(/shapes\[0\]\.stroke/);
  });
  it("reports a path outside the viewBox", () => {
    const text = JSON.stringify({ ...JSON.parse(good(1, "cat")), shapes: [frame, { ...frame, d: "M 10 10 L 350 10" }] });
    expect(jigsawProblems({ "001-cat.json": text }).join()).toMatch(/shapes\[1\]\.d.*outside/);
  });
  it("reports a picture that leaves a piece empty", () => {
    const text = JSON.stringify({ ...JSON.parse(good(1, "cat")), shapes: [{ ...frame, d: "M 10 10 L 90 90" }] });
    expect(jigsawProblems({ "001-cat.json": text }).join()).toMatch(/piece 4/);
  });

  describe("the collection", () => {
    it("n must start at 1 and have no gaps", () => {
      expect(jigsawProblems({ "002-cat.json": good(2, "cat") }).join()).toMatch(/picture 1 is missing/);
      expect(jigsawProblems({ "001-cat.json": good(1, "cat"), "003-dog.json": good(3, "dog") }).join()).toMatch(/picture 2 is missing/);
    });
    it("n must be unique", () => {
      expect(jigsawProblems({ "001-cat.json": good(1, "cat"), "001-dog.json": good(1, "dog") }).join()).toMatch(/picture 1 appears 2 times/);
    });
    it("a word is pictured once", () => {
      expect(jigsawProblems({ "001-cat.json": good(1, "cat"), "002-cat.json": good(2, "cat") }).join()).toMatch(/"cat" is already picture 1/);
    });
    it("fromDay never goes down with n (the collection never offers a word not yet taught)", () => {
      expect(jigsawProblems({ "001-cat.json": good(1, "cat", 5), "002-dog.json": good(2, "dog", 4) }).join()).toMatch(/002-dog\.json.*fromDay 4.*picture 1.*fromDay 5/);
      expect(jigsawProblems({ "001-cat.json": good(1, "cat", 4), "002-dog.json": good(2, "dog", 4) })).toEqual([]);
    });
  });
});
