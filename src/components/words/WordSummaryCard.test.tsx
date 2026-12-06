import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WordSummaryCard } from "./WordSummaryCard";

describe("WordSummaryCard (/words)", () => {
  it("the Oxford 3000 words met out of those in the app, a progress bar, and one row per level", () => {
    render(<WordSummaryCard summary={{ met: 1234, total: 2950, byLevel: [{ level: "A1", met: 800, total: 902 }, { level: "B2", met: 0, total: 700 }] }} />);
    const region = screen.getByRole("region", { name: "Oxford 3000" });
    expect(within(region).getByText("เรียนแล้ว 1,234 / 2,950 คำ")).toBeInTheDocument();
    const bar = within(region).getByRole("progressbar", { name: "เรียนแล้ว 1,234 จาก 2,950 คำของ Oxford 3000" });
    expect(bar).toHaveAttribute("aria-valuenow", "41"); // 41.8% rounded down, like the level bar on /progress
    const rows = within(region).getAllByRole("listitem").map((li) => li.textContent);
    expect(rows).toEqual(["A1800 / 902", "B20 / 700"]);
  });

  it("an empty bank: 0 / 0 and a bar at 0", () => {
    render(<WordSummaryCard summary={{ met: 0, total: 0, byLevel: [] }} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  });
});
