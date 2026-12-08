import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SpeedPicker } from "./SpeedPicker";

afterEach(() => {
  document.cookie = "ezh-speed=; path=/; max-age=0";
});

describe("SpeedPicker", () => {
  it("is a labelled radio group with ปกติ / ช้าลงเล็กน้อย, the stored one checked", () => {
    render(<SpeedPicker initial="slow" />);
    expect(screen.getByRole("radiogroup", { name: "ความเร็วของปุ่มฟัง" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => (r as HTMLInputElement).value)).toEqual(["normal", "slow"]);
    expect(screen.getByRole("radio", { name: "ช้าลงเล็กน้อย" })).toBeChecked();
  });

  it("stores the choice in the cookie of this device at once", () => {
    render(<SpeedPicker initial="normal" />);
    fireEvent.click(screen.getByRole("radio", { name: "ช้าลงเล็กน้อย" }));
    expect(document.cookie).toContain("ezh-speed=slow");
    expect(screen.getByRole("radio", { name: "ช้าลงเล็กน้อย" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "ปกติ" }));
    expect(document.cookie).toContain("ezh-speed=normal");
  });

  it("the cookie wins over a stale server value (a page restored by Back)", () => {
    document.cookie = "ezh-speed=slow; path=/";
    render(<SpeedPicker initial="normal" />);
    expect(screen.getByRole("radio", { name: "ช้าลงเล็กน้อย" })).toBeChecked();
  });

  it("touch targets are at least 44px high", () => {
    render(<SpeedPicker initial="normal" />);
    for (const r of screen.getAllByRole("radio")) expect(r.closest("label")!.className).toContain("min-h-11");
  });
});
