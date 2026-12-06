import { describe, expect, it } from "vitest";
import { drillSeed, seededRank } from "./seed";

describe("drill seed", () => {
  it("names the learner, the weakness and the local date", () => {
    expect(drillSeed("local", { angle: "skill", key: "listening" }, "2026-06-15")).toBe("local|weakness:skill:listening|2026-06-15");
  });

  it("ranks the same id the same way every time, and differently under another seed", () => {
    expect(seededRank("a", "x")).toBe(seededRank("a", "x"));
    const ids = Array.from({ length: 20 }, (_, i) => `d001-listen-${i}`);
    const order = (seed: string) => [...ids].sort((p, q) => seededRank(seed, p) - seededRank(seed, q)).join();
    expect(order("s1")).not.toBe(order("s2"));
    expect(Number.isInteger(seededRank("a", "x"))).toBe(true);
  });
});
