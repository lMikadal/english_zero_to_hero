import { describe, expect, it } from "vitest";
import { currentPicture, isPictureComplete, isPictureUnlocked, weeksOpenOnDay } from "./unlock";

const full = [0, 1, 2, 3, 4, 5, 6, 7, 8];

describe("weeksOpenOnDay", () => {
  it.each([[1, 1], [7, 1], [8, 2], [14, 2], [15, 3], [358, 52], [364, 52], [365, 53]])("day %i opens pictures up to week %i", (day, week) => {
    expect(weeksOpenOnDay(day)).toBe(week);
  });
});

describe("isPictureComplete", () => {
  it("needs all 9 pieces", () => {
    expect(isPictureComplete({ 1: full }, 1)).toBe(true);
    expect(isPictureComplete({ 1: full.slice(0, 8) }, 1)).toBe(false);
    expect(isPictureComplete({}, 1)).toBe(false);
  });
});

describe("isPictureUnlocked", () => {
  it("picture 1 is open from day 1 with nothing owned", () => {
    expect(isPictureUnlocked(1, {}, 1)).toBe(true);
  });
  it("picture 2 needs picture 1 complete", () => {
    expect(isPictureUnlocked(2, { 1: full.slice(0, 8) }, 14)).toBe(false);
    expect(isPictureUnlocked(2, { 1: full }, 14)).toBe(true);
  });
  it("picture N also needs N <= ceil(currentDay / 7)", () => {
    expect(isPictureUnlocked(2, { 1: full }, 7)).toBe(false);
    expect(isPictureUnlocked(2, { 1: full }, 8)).toBe(true);
  });
  it("picture 53 opens on day 365 when 52 is complete", () => {
    const owned = Object.fromEntries(Array.from({ length: 52 }, (_, i) => [i + 1, full]));
    expect(isPictureUnlocked(53, owned, 364)).toBe(false);
    expect(isPictureUnlocked(53, owned, 365)).toBe(true);
  });
  it("a picture with pieces stays unlocked (buying the rest of picture 1 on any day)", () => {
    expect(isPictureUnlocked(1, { 1: [0, 4] }, 1)).toBe(true);
  });
  it.each([0, 54, 1.5, Number.NaN])("there is no picture %s", (week) => {
    expect(isPictureUnlocked(week, { 1: full }, 365)).toBe(false);
  });
});

describe("currentPicture", () => {
  it("a new learner works on picture 1", () => {
    expect(currentPicture({}, 1)).toEqual({ week: 1, unlocked: true });
  });
  it("is the first picture that is not complete", () => {
    expect(currentPicture({ 1: full, 2: [3] }, 20)).toEqual({ week: 2, unlocked: true });
  });
  it("is locked when the calendar has not reached it yet", () => {
    expect(currentPicture({ 1: full }, 5)).toEqual({ week: 2, unlocked: false });
  });
  it("is null when all 53 pictures are complete", () => {
    const owned = Object.fromEntries(Array.from({ length: 53 }, (_, i) => [i + 1, full]));
    expect(currentPicture(owned, 365)).toBeNull();
  });
});
