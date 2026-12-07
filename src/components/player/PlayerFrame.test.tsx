import { render, screen } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it } from "vitest";
import { PlayerFrame } from "./PlayerFrame";

// An installed home-screen app has no browser back button: without this link a learner inside a lesson, a drill or a
// checkpoint could only finish it or kill the app (review of the manifest PR, 2026-12-07).
describe("PlayerFrame", () => {
  it("has a way out to the home page on every step, big enough to tap", () => {
    render(<PlayerFrame headingRef={createRef<HTMLHeadingElement>()} title="ฟัง" x={3} total={10} answered={false} bar={null}>step</PlayerFrame>);
    const exit = screen.getByRole("link", { name: "ออก กลับหน้าแรก" });
    expect(exit.getAttribute("href")).toBe("/");
    expect(exit.className).toMatch(/\bmin-h-11\b/);
    expect(exit.className).toMatch(/\bmin-w-11\b/);
  });
  it("keeps the heading that takes focus: the section title and the step count", () => {
    render(<PlayerFrame headingRef={createRef<HTMLHeadingElement>()} title="ฟัง" x={3} total={10} answered={false} bar={null}>step</PlayerFrame>);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("ฟังข้อ 3 / 10");
  });
});
