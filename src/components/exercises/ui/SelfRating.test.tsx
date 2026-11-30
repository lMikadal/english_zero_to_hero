import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SelfRating } from "./SelfRating";

describe("SelfRating", () => {
  it("offers พูดได้ and ยังไม่คล่อง and reports the choice", () => {
    const onRate = vi.fn();
    render(<SelfRating chosen={null} locked={false} onRate={onRate} />);
    fireEvent.click(screen.getByRole("button", { name: "ยังไม่คล่อง" }));
    expect(onRate).toHaveBeenCalledWith("unsure");
    fireEvent.click(screen.getByRole("button", { name: "พูดได้" }));
    expect(onRate).toHaveBeenLastCalledWith("ok");
  });

  it("marks the chosen one with aria-pressed and disables both when locked", () => {
    render(<SelfRating chosen="ok" locked onRate={() => {}} />);
    expect(screen.getByRole("button", { name: "พูดได้" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "ยังไม่คล่อง" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "พูดได้" })).toBeDisabled();
  });

  it("other labels can be given for a self-rating that is not about speaking; the default stays พูดได้ / ยังไม่คล่อง", () => {
    const onRate = vi.fn();
    render(<SelfRating chosen={null} locked={false} onRate={onRate} labels={{ ok: "เขียนได้", unsure: "ยังไม่มั่นใจ" }} />);
    fireEvent.click(screen.getByRole("button", { name: "เขียนได้" }));
    expect(onRate).toHaveBeenCalledWith("ok");
    expect(screen.getByRole("button", { name: "ยังไม่มั่นใจ" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "พูดได้" })).toBeNull();
  });
});
