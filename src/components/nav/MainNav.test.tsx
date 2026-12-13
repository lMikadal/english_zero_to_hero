import fs from "node:fs";
import path from "node:path";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MainNav } from "./MainNav";
import { NAV_ITEMS } from "./items";

const path_ = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => path_.value }));

const show = (p: string) => {
  path_.value = p;
  return render(<MainNav />);
};

describe("MainNav", () => {
  it("lists the four menus in order, as real links", () => {
    expect(NAV_ITEMS.map((i) => [i.label, i.href])).toEqual([["วันนี้", "/"], ["ฝึกเพิ่ม", "/practice"], ["พัฒนาการ", "/progress"], ["ตั้งค่า", "/settings"]]);
    show("/");
    const nav = screen.getByRole("navigation", { name: "เมนูหลัก" });
    expect(within(nav).getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/", "/practice", "/progress", "/settings"]);
  });

  it.each(NAV_ITEMS)("on $href only $label is current, and its label is hidden visually but still its accessible name", ({ href, label }) => {
    show(href);
    const nav = screen.getByRole("navigation", { name: "เมนูหลัก" });
    const current = within(nav).getAllByRole("link", { current: "page" });
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAttribute("href", href);
    expect(current[0]).toHaveAccessibleName(label);
    expect(within(current[0]).getByText(label)).toHaveClass("sr-only");
  });

  it("other menus show icon and a visible label", () => {
    show("/practice");
    const nav = screen.getByRole("navigation", { name: "เมนูหลัก" });
    for (const label of ["วันนี้", "พัฒนาการ", "ตั้งค่า"]) {
      const link = within(nav).getByRole("link", { name: label });
      expect(link).not.toHaveAttribute("aria-current");
      expect(within(link).getByText(label)).not.toHaveClass("sr-only");
      expect(link.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    }
  });

  it("a nested route keeps its menu current, and / is not current on other pages", () => {
    show("/practice/anything");
    expect(screen.getByRole("link", { name: "ฝึกเพิ่ม" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "วันนี้" })).not.toHaveAttribute("aria-current");
  });

  it("every link is at least 44px tall (min-h-11) and the bar respects the bottom safe area", () => {
    show("/");
    const nav = screen.getByRole("navigation", { name: "เมนูหลัก" });
    for (const link of within(nav).getAllByRole("link")) expect(link.className).toMatch(/\bmin-h-11\b/);
    expect(nav.className).toMatch(/safe-area-inset-bottom/);
  });

  it("the bar background carries the notch class and the track holds the index of the current menu", () => {
    const { container } = show("/progress");
    expect(container.querySelector(".nav-notch")).not.toBeNull();
    const track = container.querySelector(".nav-track") as HTMLElement;
    expect(track.style.getPropertyValue("--ci")).toBe("2");
    expect(track.style.getPropertyValue("--cn")).toBe("4");
  });

  describe("the current-menu circle slides to the menu that was tapped", () => {
    const css = () => fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

    it("is one element outside the links, so it can move instead of being drawn again", () => {
      const { container, rerender } = show("/");
      const dot = container.querySelector(".nav-dot") as HTMLElement;
      expect(container.querySelectorAll(".nav-dot")).toHaveLength(1);
      expect(dot.closest("a")).toBeNull();
      expect(dot).toHaveAttribute("aria-hidden", "true");
      expect(dot.className).toMatch(/\bpointer-events-none\b/);
      path_.value = "/settings";
      rerender(<MainNav />);
      expect(container.querySelector(".nav-dot")).toBe(dot); // the same node: only --ci changed
      expect((container.querySelector(".nav-track") as HTMLElement).style.getPropertyValue("--ci")).toBe("3");
    });

    it("the current link keeps the circle's area as its tap target, and is drawn over the circle so its focus ring shows", () => {
      const { container } = show("/progress");
      const link = screen.getByRole("link", { current: "page" });
      const area = link.querySelector("span[aria-hidden='true']") as HTMLElement;
      const dot = container.querySelector(".nav-dot") as HTMLElement;
      // same box as the circle: raised 23px, 54px wide, centred
      for (const cls of ["absolute", "-top-[23px]", "size-[54px]", "left-1/2", "-translate-x-1/2", "rounded-full"]) {
        expect(area.className.split(" ")).toContain(cls);
        if (cls !== "left-1/2") expect(dot.className.split(" ")).toContain(cls);
      }
      expect(dot.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); // the link comes later: it paints on top
    });

    it("shows the current menu's icon and is not drawn when no menu is current", () => {
      const { container } = show("/practice");
      expect(container.querySelector(".nav-dot svg[aria-hidden='true']")).not.toBeNull();
      expect(show("/somewhere-else").container.querySelector(".nav-dot")).toBeNull();
    });

    it("globals.css registers --ci as a number, moves it with a transition, and derives --cx for the notch, the ring and the circle from it", () => {
      expect(css()).toMatch(/@property --ci\s*\{[^}]*syntax:\s*"<number>"[^}]*inherits:\s*true/);
      expect(/\.nav-track\s*\{([^}]*)\}/.exec(css())?.[1]).toMatch(/transition:\s*--ci\s+\d+ms/);
      const derived = /\.nav-notch,\s*\.nav-ring,\s*\.nav-dot\s*\{([^}]*)\}/.exec(css())?.[1] ?? "";
      expect(derived).toMatch(/--cx:\s*calc\([^;]*var\(--ci\)[^;]*var\(--cn\)/);
      expect(/[^,]\n\.nav-dot\s*\{([^}]*)\}/.exec(css())?.[1]).toMatch(/left:\s*var\(--cx\)/);
    });

    it("does not move when the device asks for reduced motion", () => {
      expect(css()).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.nav-track\s*\{\s*transition:\s*none/);
    });
  });

  it("globals.css cuts the notch with a mask using the --cx variable, no raw colour hidden in a class", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    const rule = css.slice(css.indexOf(".nav-notch"));
    expect(rule).toMatch(/mask-image:\s*radial-gradient\([^;]*var\(--cx\)/);
  });

  describe("outline ring around the notch (design 13: the bar's outline follows the notch curve)", () => {
    const ring = (c: HTMLElement) => c.querySelector(".nav-ring") as HTMLElement | null;

    it.each(NAV_ITEMS)("on $href there is one decorative ring layer centred like the notch", ({ href }) => {
      const { container } = show(href);
      const layer = ring(container);
      expect(layer).not.toBeNull();
      expect(container.querySelectorAll(".nav-ring")).toHaveLength(1);
      expect(layer).toHaveAttribute("aria-hidden", "true");
      expect(layer!.textContent).toBe("");
      // the ring and the notch take --cx from the same rule and the same --ci on the track, so the two always line up
      expect(layer!.closest(".nav-track")).toBe(container.querySelector(".nav-notch")!.closest(".nav-track"));
      expect(layer!.getAttribute("style")).toBeNull();
    });

    it("is not drawn when no menu is current (there is no notch either)", () => {
      const { container } = show("/somewhere-else");
      expect(container.querySelector(".nav-notch")).toBeNull();
      expect(ring(container)).toBeNull();
    });

    it("globals.css draws it from tokens only: a --line fill, masked to a thin circle band around the notch", () => {
      const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
      const rule = /\*\/\s*\.nav-ring\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
      expect(rule).toMatch(/background(-color)?:\s*var\(--line\)/);
      expect(rule).toMatch(/mask-image:\s*radial-gradient\([^;]*var\(--cx\)/);
      // the opaque stop inside mask-image is alpha only (as in .nav-notch), not a colour that is painted
      expect(rule.replace(/#0{3}/g, "")).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i);
    });

    it("sits inside the bar box (same rounded corners), under the links", () => {
      const { container } = show("/");
      const classes = ring(container)!.className;
      expect(classes).toMatch(/\babsolute\b/);
      expect(classes).toMatch(/\binset-0\b/);
      expect(classes).toMatch(/\brounded-full\b/);
      expect(classes).toMatch(/\bpointer-events-none\b/);
    });

    it("the notch and the ring take radius and centre from the same custom properties, with no raw numbers", () => {
      const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
      const body = (sel: RegExp) => sel.exec(css)?.[1] ?? "";
      const shared = body(/\.nav-notch,\s*\.nav-ring\s*\{([^}]*)\}/);
      expect(shared).toMatch(/--notch-y:\s*\d+px/);
      expect(shared).toMatch(/--notch-r:\s*\d+px/);
      for (const [name, rule] of [["nav-notch", body(/\*\/\s*\.nav-notch\s*\{([^}]*)\}/)], ["nav-ring", body(/\*\/\s*\.nav-ring\s*\{([^}]*)\}/)]]) {
        expect(rule, name).toMatch(/var\(--notch-r\)/);
        expect(rule, name).toMatch(/var\(--notch-y\)/);
        // every length in the gradient is a calc() of the variables; a bare px number would be a second source of truth
        expect(rule.replace(/calc\([^()]*(?:\([^()]*\)[^()]*)*\)/g, "").replace(/var\([^)]*\)/g, ""), name).not.toMatch(/\d+(\.\d+)?px/);
      }
    });
  });
});
