import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DayPath, walkDays } from "./DayPath";

const states = (focus: number, finishedThrough: number) => walkDays(focus, finishedThrough).map((d) => `${d.day}:${d.state}`);

describe("walkDays (the five stops of the ทางเดิน line on the home page)", () => {
  it("a new learner: day 1 is today, the next four are still ahead", () => {
    expect(states(1, 0)).toEqual(["1:today", "2:next", "3:next", "4:next", "5:next"]);
  });

  it("day 2 to do: day 1 finished, day 2 is today", () => {
    expect(states(2, 1)).toEqual(["1:done", "2:today", "3:next", "4:next", "5:next"]);
  });

  it("further on: two finished days before today, two ahead", () => {
    expect(states(100, 99)).toEqual(["98:done", "99:done", "100:today", "101:next", "102:next"]);
  });

  it("today's lesson finished: today is a finished dot, no ring", () => {
    expect(states(2, 2)).toEqual(["1:done", "2:done", "3:next", "4:next", "5:next"]);
    expect(states(40, 40)).toEqual(["38:done", "39:done", "40:done", "41:next", "42:next"]);
  });

  it("never draws a day after 365", () => {
    expect(states(365, 364)).toEqual(["363:done", "364:done", "365:today"]);
  });
});

describe("DayPath", () => {
  it("is decoration with a text equivalent on the page: hidden from screen readers", () => {
    const { container } = render(<DayPath focus={2} finishedThrough={1} />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("draws one stop per day from the data, finished days solid and today as a ring", () => {
    const { container } = render(<DayPath focus={4} finishedThrough={3} />);
    const stops = [...container.querySelectorAll("[data-day]")].map((g) => `${g.getAttribute("data-day")}:${g.getAttribute("data-state")}`);
    expect(stops).toEqual(["2:done", "3:done", "4:today", "5:next", "6:next"]);
    const done = container.querySelector('[data-state="done"] circle')!;
    expect(done.getAttribute("class")).toMatch(/\bfill-accent\b/);
    const ring = container.querySelectorAll('[data-state="today"] circle');
    expect(ring).toHaveLength(2); // the ring and its centre dot
    expect(ring[0].getAttribute("class")).toMatch(/\bfill-card\b.*\bstroke-accent\b|\bstroke-accent\b.*\bfill-card\b/);
  });

  it("colours come from the tokens only", () => {
    const { container } = render(<DayPath focus={1} finishedThrough={0} />);
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(|var\(--/i);
  });

  it("gives way to the day heading at 360px: it may shrink (no fixed or minimum width), up to 120px", () => {
    const { container } = render(<DayPath focus={120} finishedThrough={119} />);
    const svg = container.querySelector("svg")!;
    expect(svg).not.toHaveAttribute("width");
    const cls = svg.getAttribute("class")!;
    expect(cls).toMatch(/\bmin-w-0\b/);
    expect(cls).toMatch(/\bmax-w-\[120px\]/);
    expect(cls).not.toMatch(/(^|\s)w-\[120px\]/);
  });
});
