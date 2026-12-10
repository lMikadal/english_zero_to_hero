import { afterEach, describe, expect, it, vi } from "vitest";
import { BAR_ROOM, keepInView } from "./keep-in-view";

// ui-v3 audit #3: before an answer the player's bar now holds ตรวจคำตอบ, so it is taller than its padding. keepInView must
// keep the target above the bar as it really is, not above a fixed allowance.
const box = (top: number, bottom: number) => {
  const el = document.createElement("div");
  el.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) });
  return el;
};

describe("keepInView", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    Reflect.deleteProperty(window, "visualViewport");
    vi.restoreAllMocks();
  });

  it("keeps the target above the action bar when the bar is taller than the fixed allowance", () => {
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(800);
    const bar = box(716, 800); // 84px: the check button and the safe-area padding
    bar.dataset.testid = "action-bar";
    document.body.append(bar);
    const scroll = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    keepInView(box(700, 740));
    expect(scroll).toHaveBeenCalledWith({ top: 24, behavior: "instant" });
  });

  it("a bar below the visible area (under the iOS keyboard) only takes the fixed allowance", () => {
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(800);
    Object.defineProperty(window, "visualViewport", { configurable: true, value: { offsetTop: 0, height: 400 } });
    const bar = box(716, 800);
    bar.dataset.testid = "action-bar";
    document.body.append(bar);
    const scroll = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    keepInView(box(300, 380));
    expect(scroll).toHaveBeenCalledWith({ top: 380 - (400 - BAR_ROOM), behavior: "instant" });
  });

  it("does nothing when the target is already clear of the bar", () => {
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(800);
    const scroll = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    keepInView(box(600, 700));
    expect(scroll).not.toHaveBeenCalled();
  });
});
