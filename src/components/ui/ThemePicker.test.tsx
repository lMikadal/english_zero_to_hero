import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ThemePicker } from "./ThemePicker";

afterEach(() => {
  document.cookie = "ezh-theme=; path=/; max-age=0";
  document.documentElement.removeAttribute("data-theme");
});

describe("ThemePicker", () => {
  it("is a labelled radio group with สว่าง / มืด / ตามเครื่อง", () => {
    render(<ThemePicker initial="system" />);
    const group = screen.getByRole("radiogroup", { name: "ธีม" });
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => (r as HTMLInputElement).value)).toEqual(["light", "dark", "system"]);
    for (const name of ["สว่าง", "มืด", "ตามเครื่อง"]) expect(screen.getByRole("radio", { name })).toBeInTheDocument();
  });

  it("has a single accessible name for the group (one visible label, no duplicate aria-label)", () => {
    render(<ThemePicker initial="system" />);
    expect(screen.getAllByText("ธีม")).toHaveLength(1);
    const group = screen.getByRole("radiogroup", { name: "ธีม" });
    expect(group).not.toHaveAttribute("aria-label");
    expect(group).toHaveAttribute("aria-labelledby");
  });

  it("offsets the focus outline so it stays visible on the checked (accent) option", () => {
    render(<ThemePicker initial="light" />);
    expect(screen.getByRole("radio", { name: "สว่าง" }).closest("label")!.className).toContain("has-[:focus-visible]:outline-offset-2");
  });

  it("checks the stored choice", () => {
    render(<ThemePicker initial="dark" />);
    expect(screen.getByRole("radio", { name: "มืด" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "สว่าง" })).not.toBeChecked();
  });

  it("applies immediately to <html data-theme> and stores the cookie", () => {
    render(<ThemePicker initial="system" />);
    fireEvent.click(screen.getByRole("radio", { name: "มืด" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.cookie).toContain("ezh-theme=dark");
    fireEvent.click(screen.getByRole("radio", { name: "สว่าง" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.cookie).toContain("ezh-theme=light");
    expect(screen.getByRole("radio", { name: "สว่าง" })).toBeChecked();
  });

  it("on mount it shows the choice stored in the cookie, not a stale initial value (a page restored by the router)", () => {
    document.cookie = "ezh-theme=dark; path=/";
    render(<ThemePicker initial="light" />);
    expect(screen.getByRole("radio", { name: "มืด" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "สว่าง" })).not.toBeChecked();
  });

  it("re-reads the cookie when the browser shows the page from its back/forward cache (pageshow persisted)", () => {
    document.cookie = "ezh-theme=light; path=/";
    render(<ThemePicker initial="light" />);
    expect(screen.getByRole("radio", { name: "สว่าง" })).toBeChecked();
    document.cookie = "ezh-theme=system; path=/"; // chosen on another page meanwhile
    act(() => {
      const shown = new Event("pageshow");
      Object.defineProperty(shown, "persisted", { value: true });
      window.dispatchEvent(shown);
    });
    expect(screen.getByRole("radio", { name: "ตามเครื่อง" })).toBeChecked();
  });

  it("with no cookie it follows the theme on <html>", () => {
    document.documentElement.dataset.theme = "dark";
    render(<ThemePicker initial="system" />);
    expect(screen.getByRole("radio", { name: "มืด" })).toBeChecked();
  });
});
