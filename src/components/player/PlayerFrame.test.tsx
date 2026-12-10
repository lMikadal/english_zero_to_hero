import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

const frame = (extra: Partial<React.ComponentProps<typeof PlayerFrame>> = {}) =>
  render(
    <PlayerFrame headingRef={createRef<HTMLHeadingElement>()} title="ฟัง" x={3} total={10} answered={false} bar={<button type="button">ถัดไป</button>} {...extra}>
      <button type="button">step</button>
    </PlayerFrame>,
  );
const bar = () => screen.getByTestId("action-bar");

// ui-v3 step 1 (design/ui-v3/mockups/lesson-correct.html, lesson-wrong.html; audit #2): right and wrong look different.
describe("PlayerFrame answer bar", () => {
  it("right: a good-soft panel with a 2px good top border, rounded on top, that slides up", () => {
    frame({ answered: true, tone: "good" });
    for (const c of ["bg-good-soft", "border-t-2", "border-good", "rounded-t-[20px]", "feedback-bar-in"]) expect(bar()).toHaveClass(c);
    expect(bar()).not.toHaveClass("bg-card");
  });
  it("wrong: a bad-soft panel with a 2px bad top border, that slides up", () => {
    frame({ answered: true, tone: "bad" });
    for (const c of ["bg-bad-soft", "border-t-2", "border-bad", "rounded-t-[20px]", "feedback-bar-in"]) expect(bar()).toHaveClass(c);
  });
  it("an answer with no right or wrong (saved, self-rated, checkpoint) keeps the card panel and does not move", () => {
    frame({ answered: true });
    for (const c of ["bg-card", "border-t", "border-line"]) expect(bar()).toHaveClass(c);
    for (const c of ["bg-good-soft", "bg-bad-soft", "feedback-bar-in"]) expect(bar()).not.toHaveClass(c);
  });
  it("before an answer: plain page background, no tone even if one is passed", () => {
    frame({ answered: false, tone: "good" });
    expect(bar()).toHaveClass("bg-bg");
    for (const c of ["bg-good-soft", "feedback-bar-in", "border-t-2"]) expect(bar()).not.toHaveClass(c);
  });
});

// audit #14: the header progress bar is 8px and moves smoothly (the motion itself lives in globals.css, motion.test.ts).
describe("PlayerFrame progress bar", () => {
  it("is 8px thick and its fill carries the progress-fill class at the step's width", () => {
    const { container } = frame();
    const fill = container.querySelector(".progress-fill") as HTMLElement;
    expect(fill).not.toBeNull();
    expect(fill.style.width).toBe("30%");
    expect(fill).toHaveClass("h-2", "bg-accent");
    expect(fill.parentElement).toHaveClass("h-2", "bg-line");
  });
});

// audit #4 (design/ui-v3/mockups/lesson-exit.html): × asks before leaving once something was answered.
describe("PlayerFrame exit", () => {
  const LEAVE = { title: "ออกจากบทเรียนนี้?", text: "ถ้าออกตอนนี้ ครั้งหน้าจะเริ่มบทนี้ใหม่ตั้งแต่ข้อแรก", stay: "เรียนต่อ", leave: "ออกจากบทเรียน" };
  const exit = () => screen.getByRole("link", { name: "ออก กลับหน้าแรก" });

  it("with nothing to lose (no `leave`), × is a plain link home and opens nothing", async () => {
    frame();
    // jsdom does not navigate: the click simply must not be stopped and no dialog appears
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    exit().dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("with `leave`, × stays on the page and opens a modal sheet named by its title and described by its text", async () => {
    frame({ leave: LEAVE });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    act(() => { exit().dispatchEvent(click); });
    expect(click.defaultPrevented).toBe(true);
    const dialog = screen.getByRole("dialog", { name: LEAVE.title });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription(LEAVE.text);
    expect(dialog).toHaveClass("leave-sheet-in");
    // the safe action is the main one and takes focus; leaving is the secondary one, a real link home
    const stay = within(dialog).getByRole("button", { name: "เรียนต่อ" });
    expect(stay).toHaveFocus();
    expect(stay.className).toMatch(/\bbg-accent\b/);
    const leave = within(dialog).getByRole("link", { name: "ออกจากบทเรียน" });
    expect(leave).toHaveAttribute("href", "/");
    expect(leave.className).not.toMatch(/\bbg-accent\b/);
    for (const el of [stay, leave]) expect(el.className).toMatch(/\bmin-h-1[12]\b/);
    // the page behind cannot be reached
    expect(screen.getByRole("main", { hidden: true })).toHaveAttribute("inert");
  });

  it("เรียนต่อ closes the sheet and puts focus back on ×", async () => {
    frame({ leave: LEAVE });
    await userEvent.click(exit());
    await userEvent.click(screen.getByRole("button", { name: "เรียนต่อ" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(exit()).toHaveFocus();
    expect(screen.getByRole("main")).not.toHaveAttribute("inert");
  });

  it("Escape closes it and focus returns to ×", async () => {
    frame({ leave: LEAVE });
    await userEvent.click(exit());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(exit()).toHaveFocus();
  });

  it("a tap on the backdrop closes it and focus returns to ×", async () => {
    frame({ leave: LEAVE });
    await userEvent.click(exit());
    await userEvent.click(screen.getByTestId("leave-backdrop"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(exit()).toHaveFocus();
  });

  it("Escape still closes it after focus was lost (a tap on the sheet's text moves focus to the page)", async () => {
    frame({ leave: LEAVE });
    await userEvent.click(exit());
    (document.activeElement as HTMLElement).blur();
    expect(document.body).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Tab from outside the sheet goes into it", async () => {
    frame({ leave: LEAVE });
    await userEvent.click(exit());
    (document.activeElement as HTMLElement).blur();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "เรียนต่อ" })).toHaveFocus();
  });

  it("the page behind does not scroll while the sheet is open, and scrolls again after", async () => {
    document.body.style.overflow = "auto";
    frame({ leave: LEAVE });
    await userEvent.click(exit());
    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByTestId("leave-backdrop").className).toMatch(/\btouch-none\b/);
    await userEvent.keyboard("{Escape}");
    expect(document.body.style.overflow).toBe("auto");
    document.body.style.overflow = "";
  });

  it("a click meant for a new tab (Ctrl, Cmd, Shift or the middle button) is left to the browser", () => {
    frame({ leave: LEAVE });
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) {
      const click = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
      act(() => { exit().dispatchEvent(click); });
      expect(screen.queryByRole("dialog")).toBeNull();
    }
  });

  it("keeps Tab inside the sheet in both directions", async () => {
    frame({ leave: LEAVE });
    await userEvent.click(exit());
    const stay = screen.getByRole("button", { name: "เรียนต่อ" });
    const leave = screen.getByRole("link", { name: "ออกจากบทเรียน" });
    await userEvent.tab();
    expect(leave).toHaveFocus();
    await userEvent.tab();
    expect(stay).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(leave).toHaveFocus();
  });

  it("puts no Thai text under lang=en", async () => {
    frame({ leave: LEAVE });
    await userEvent.click(exit());
    expect(screen.getByRole("dialog").closest("[lang='en']")).toBeNull();
    expect(screen.getByRole("dialog").querySelector("[lang='en']")).toBeNull();
  });
});
