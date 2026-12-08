import { describe, expect, it } from "vitest";
import { DEFAULT_SPEED, SPEED_COOKIE, SPEEDS, parseSpeed, speedCookie, speedRate } from "./speed";

describe("listening speed (per device)", () => {
  it("has two choices, normal by default", () => {
    expect(SPEEDS).toEqual(["normal", "slow"]);
    expect(DEFAULT_SPEED).toBe("normal");
  });
  it("parses the cookie value, falling back to normal", () => {
    expect(parseSpeed("slow")).toBe("slow");
    for (const v of [undefined, null, "", "fast", "0.5"]) expect(parseSpeed(v)).toBe("normal");
  });
  it("normal is 1x; slow is slower than normal but faster than the 0.75x button", () => {
    expect(speedRate("normal")).toBe(1);
    expect(speedRate("slow")).toBeLessThan(1);
    expect(speedRate("slow")).toBeGreaterThan(0.75);
  });
  it("writes a one-year, site-wide cookie", () => {
    expect(speedCookie("slow")).toBe(`${SPEED_COOKIE}=slow; path=/; max-age=31536000; samesite=lax`);
  });
});
