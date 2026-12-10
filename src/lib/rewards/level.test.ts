import { describe, expect, it } from "vitest";
import { levelFromPoints, levelProgress, pointsForLevel } from "./level";

// docs/PROGRESS.md "แต้มและจิ๊กซอว์": points needed to reach level n = 2(n-1)(2n+1)
const TABLE: Array<[number, number]> = [
  [1, 0], [2, 10], [3, 28], [4, 54], [5, 88], [6, 130], [7, 180], [8, 238], [9, 304], [10, 378], [11, 460], [12, 550],
  [13, 648], [14, 754], [15, 868], [16, 990], [17, 1120], [18, 1258], [19, 1404], [20, 1558], [21, 1720], [22, 1890],
  [23, 2068], [24, 2254], [25, 2448],
];
const closedForm = (points: number) => Math.floor((1 + Math.sqrt(4 * points + 9)) / 4);

describe("pointsForLevel", () => {
  it.each(TABLE)("level %i needs %i lifetime points", (n, points) => {
    expect(pointsForLevel(n)).toBe(points);
  });
  it.each([0, -1, 1.5, Number.NaN])("refuses a level that is not an integer >= 1 (%s)", (n) => {
    expect(() => pointsForLevel(n)).toThrow();
  });
});

describe("levelFromPoints", () => {
  it("starts at level 1", () => {
    expect(levelFromPoints(0)).toBe(1);
  });
  it.each(TABLE.slice(1))("reaches level %i exactly at %i points, not one point before", (n, points) => {
    expect(levelFromPoints(points)).toBe(n);
    expect(levelFromPoints(points - 1)).toBe(n - 1);
  });
  it("has no cap", () => {
    expect(levelFromPoints(pointsForLevel(200))).toBe(200);
    expect(levelFromPoints(10_000_000)).toBe(closedForm(10_000_000));
  });
  it("agrees with the closed form floor((1 + sqrt(4L + 9)) / 4) for every total up to 5,000", () => {
    for (let points = 0; points <= 5000; points++) expect(levelFromPoints(points), `at ${points}`).toBe(closedForm(points));
  });
  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("refuses a total that is not a whole number >= 0 (%s)", (points) => {
    expect(() => levelFromPoints(points)).toThrow();
  });
});

describe("levelProgress", () => {
  it("a new learner: level 1, 0 of 10 points to level 2", () => {
    expect(levelProgress(0)).toEqual({ level: 1, levelStart: 0, nextLevelAt: 10, intoLevel: 0, toNext: 10 });
  });
  it("in the middle of a level", () => {
    expect(levelProgress(40)).toEqual({ level: 3, levelStart: 28, nextLevelAt: 54, intoLevel: 12, toNext: 14 });
  });
  it("exactly on a boundary: the new level with nothing into it", () => {
    expect(levelProgress(54)).toEqual({ level: 4, levelStart: 54, nextLevelAt: 88, intoLevel: 0, toNext: 34 });
  });
});
