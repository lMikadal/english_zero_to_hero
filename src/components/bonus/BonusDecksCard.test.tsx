import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { smallTargets } from "@/components/exercises/touch-target-check";
import type { BonusOverview } from "@/lib/bonus/server";
import { BonusDecksCard } from "./BonusDecksCard";

const decks = (over: Partial<Record<"A1" | "A2" | "B1" | "B2", { learned: number; unlocked: boolean }>> = {}): BonusOverview["decks"] =>
  ([["A1", 100, 60], ["A2", 250, 150], ["B1", 385, 270], ["B2", 515, 365]] as const).map(([level, total, day]) => ({
    level, total, unlockAfterDay: day, learned: over[level]?.learned ?? 0, unlocked: over[level]?.unlocked ?? false,
  }));

describe("BonusDecksCard (/practice)", () => {
  it("a region named ชุดคำเสริม listing the four decks with learned / total, locked decks with the day that opens them", () => {
    const { container } = render(<BonusDecksCard overview={{ decks: decks({ A1: { learned: 12, unlocked: true } }), next: { level: "A1", ids: Array.from({ length: 10 }, (_, i) => `v-w${i}`) } }} />);
    const region = screen.getByRole("region", { name: "ชุดคำเสริม" });
    const items = within(region).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "A1เรียนแล้ว 12 / 100",
      "A2ล็อกอยู่ · เปิดเมื่อเรียนจบวันที่ 150",
      "B1ล็อกอยู่ · เปิดเมื่อเรียนจบวันที่ 270",
      "B2ล็อกอยู่ · เปิดเมื่อเรียนจบวันที่ 365",
    ]);
    const link = within(region).getByRole("link", { name: "เรียนคำใหม่ 10 คำ (ชุด A1)" });
    expect(link).toHaveAttribute("href", "/bonus");
    expect(smallTargets(container)).toEqual([]);
  });

  it("a short remainder says how many words are left", () => {
    render(<BonusDecksCard overview={{ decks: decks({ A1: { learned: 97, unlocked: true } }), next: { level: "A1", ids: ["v-a", "v-b", "v-c"] } }} />);
    expect(screen.getByRole("link", { name: "เรียนคำใหม่ 3 คำ (ชุด A1)" })).toBeInTheDocument();
  });

  it("nothing open yet: no button, says when the first deck opens", () => {
    render(<BonusDecksCard overview={{ decks: decks(), next: null }} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("region", { name: "ชุดคำเสริม" })).toHaveTextContent("ชุด A1 เปิดเมื่อเรียนจบวันที่ 60");
  });

  it("every open deck finished: no button, says so", () => {
    render(<BonusDecksCard overview={{ decks: decks({ A1: { learned: 100, unlocked: true } }), next: null }} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("region", { name: "ชุดคำเสริม" })).toHaveTextContent("เรียนครบทุกชุดที่เปิดแล้ว");
  });

  it("the overview could not be read: nothing is shown", () => {
    const { container } = render(<BonusDecksCard overview={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
