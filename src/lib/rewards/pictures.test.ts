import { describe, expect, it } from "vitest";
import { currentPicture, type PictureMeta } from "./pictures";

/** Pictures 1..4 taught on days 1, 3, 3, 5 (fromDay never goes down with n: a validator rule). */
const COLLECTION: PictureMeta[] = [
  { n: 1, fromDay: 1 },
  { n: 2, fromDay: 3 },
  { n: 3, fromDay: 3 },
  { n: 4, fromDay: 5 },
];
const set = (...xs: number[]) => new Set(xs);

describe("currentPicture", () => {
  it("a new learner who has not finished day 1 waits for day 1", () => {
    expect(currentPicture(COLLECTION, set(), set())).toEqual({ status: "finish_day", day: 1 });
  });
  it("after day 1: picture 1", () => {
    expect(currentPicture(COLLECTION, set(), set(1))).toEqual({ status: "open", n: 1 });
  });
  it("is the lowest unsolved picture whose lesson is done", () => {
    expect(currentPicture(COLLECTION, set(1), set(1, 2, 3))).toEqual({ status: "open", n: 2 });
    expect(currentPicture(COLLECTION, set(1, 2), set(1, 2, 3))).toEqual({ status: "open", n: 3 });
  });
  it("no weekly limit: a right guess opens the next picture at once when its lesson is done", () => {
    expect(currentPicture(COLLECTION, set(1, 2, 3), set(1, 2, 3, 4, 5))).toEqual({ status: "open", n: 4 });
  });
  it("when the next picture's lesson is not done: finish that day", () => {
    expect(currentPicture(COLLECTION, set(1), set(1, 2))).toEqual({ status: "finish_day", day: 3 });
    expect(currentPicture(COLLECTION, set(1, 2, 3), set(1, 2, 3, 4))).toEqual({ status: "finish_day", day: 5 });
  });
  it("a lesson done out of order: the lowest unsolved picture that is open wins, a lower locked one is skipped", () => {
    expect(currentPicture(COLLECTION, set(), set(3))).toEqual({ status: "open", n: 2 });
  });
  it("all solved for now when every picture in the collection is solved", () => {
    expect(currentPicture(COLLECTION, set(1, 2, 3, 4), set(1, 2, 3, 4, 5))).toEqual({ status: "all_solved" });
  });
  it("an empty collection is all solved for now (nothing to guess yet)", () => {
    expect(currentPicture([], set(), set(1))).toEqual({ status: "all_solved" });
  });
  it("does not depend on the order the collection is given in", () => {
    expect(currentPicture([...COLLECTION].reverse(), set(1), set(1, 3))).toEqual({ status: "open", n: 2 });
  });
  it("a solved picture that is no longer in the collection changes nothing", () => {
    expect(currentPicture(COLLECTION, set(7), set(1))).toEqual({ status: "open", n: 1 });
  });
});
