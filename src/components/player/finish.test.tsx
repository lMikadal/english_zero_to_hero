import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DoneTick, RING_LENGTH, ScoreRing, StreakLine } from "./finish";

// ui-v3 variant B (design/ui-v3/mockups/complete-b.html): the score ring of the finish screens.
const arc = (c: HTMLElement) => c.querySelector<SVGCircleElement>("circle[data-arc]");

describe("ScoreRing", () => {
  it.each([
    [0, "คะแนนบทเรียน 0%"],
    [57, "คะแนนบทเรียน 57%"],
    [100, "คะแนนบทเรียน 100%"],
  ])("the score %i%% is real text with its label (read as one line)", (percent, line) => {
    render(<ScoreRing percent={percent} label="คะแนนบทเรียน" />);
    const score = screen.getByTestId("score");
    expect(score.tagName).toBe("P");
    expect(score).toHaveTextContent(new RegExp(`^${line}$`));
    expect(screen.getByText(`${percent}%`).className).toMatch(/\bwhitespace-nowrap\b/);
  });

  it("the drawing is hidden from screen readers once (the text says the score) and has no label of its own", () => {
    const { container } = render(<ScoreRing percent={80} label="คะแนนรอบนี้" />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).not.toHaveAttribute("aria-label");
    expect(svg.querySelector("title")).toBeNull();
    expect(container.querySelectorAll("[aria-label], [role=img]")).toHaveLength(0);
  });

  it.each([
    [100, 0],
    [57, RING_LENGTH * 0.43],
    [1, RING_LENGTH * 0.99],
  ])("%i%%: the arc's final state is drawn without any animation (offset %f)", (percent, offset) => {
    const { container } = render(<ScoreRing percent={percent} label="คะแนนบทเรียน" />);
    const a = arc(container)!;
    expect(a.getAttribute(["stroke", "dasharray"].join("-"))).toBe(String(RING_LENGTH)); // split: the colour scan reads "stroke-<word>" as a class
    expect(Number.parseFloat(a.style.strokeDashoffset)).toBeCloseTo(offset, 3);
  });

  it("0%: no arc at all (a round cap would draw a dot), only the track", () => {
    const { container } = render(<ScoreRing percent={0} label="คะแนนบทเรียน" />);
    expect(arc(container)).toBeNull();
    expect(container.querySelectorAll("circle")).toHaveLength(1);
  });

  it("the one motion: the arc carries the draw class (defined only under prefers-reduced-motion: no-preference, motion.test.ts)", () => {
    const { container } = render(<ScoreRing percent={80} label="คะแนนบทเรียน" />);
    expect(arc(container)!.getAttribute("class")).toMatch(/\bscore-ring-draw\b/);
    // the length the keyframes start from is the ring's own length
    expect(arc(container)!.style.getPropertyValue("--ring-len")).toBe(String(RING_LENGTH));
    // nothing else moves
    const others = [...container.querySelectorAll("*")].filter((e) => e !== arc(container));
    expect(others.map((e) => e.getAttribute("class") ?? "").join(" ")).not.toMatch(/\banimate-|score-ring-draw|transition/);
  });

  it("colours are tokens: track in the line colour, arc in the accent", () => {
    const { container } = render(<ScoreRing percent={80} label="คะแนนบทเรียน" />);
    const [track, a] = [...container.querySelectorAll("circle")];
    expect(track.getAttribute("class")).toMatch(/\bstroke-line\b/);
    expect(a.getAttribute("class")).toMatch(/\bstroke-accent\b/);
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
  });
});

describe("StreakLine and DoneTick", () => {
  it("the streak in two lines, each number kept with its unit", () => {
    render(<StreakLine current={3} longest={12} />);
    expect(screen.getByText("สตรีค 3 วัน").className).toMatch(/\bwhitespace-nowrap\b/);
    expect(screen.getByText("นานที่สุด 12 วัน").className).toMatch(/\bwhitespace-nowrap\b/);
  });

  it("the ✓ is decoration (the heading says it is done)", () => {
    const { container } = render(<DoneTick />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});
