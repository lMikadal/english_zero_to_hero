import { describe, expect, it } from "vitest";
import { nextReview } from "./next-review";

const TZ = "Asia/Bangkok";
const NOW = new Date("2026-12-06T05:00:00Z"); // 12:00 in Bangkok

describe("nextReview (the word detail page)", () => {
  it("no cards: null", () => expect(nextReview([], NOW, TZ)).toBeNull());
  it("the earliest due of the word's cards, as a date in the learner's zone", () => {
    expect(nextReview([{ due: new Date("2026-12-10T20:00:00Z") }, { due: new Date("2026-12-08T17:30:00Z") }], NOW, TZ)).toEqual({ date: "2026-12-09", dueNow: false });
  });
  it("due today or earlier (in the learner's zone): dueNow", () => {
    expect(nextReview([{ due: new Date("2026-12-06T16:00:00Z") }], NOW, TZ)).toEqual({ date: "2026-12-06", dueNow: true });
    expect(nextReview([{ due: new Date("2026-12-01T00:00:00Z") }], NOW, TZ)).toEqual({ date: "2026-12-01", dueNow: true });
    expect(nextReview([{ due: new Date("2026-12-06T17:00:00Z") }], NOW, TZ)).toEqual({ date: "2026-12-07", dueNow: false });
  });
});
