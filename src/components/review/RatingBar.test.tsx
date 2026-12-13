// The four rating buttons sit in a 4-column grid at 360px (about 66px of text width each). At 14px (ui-v3) a long
// interval wraps to two lines: the label must be allowed to wrap, and the other three buttons must grow with it.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { formatInterval } from "@/lib/srs/format";
import { RATING_LABEL_TH } from "@/lib/srs/scheduler";
import { RatingBar } from "./RatingBar";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** The longest text formatInterval can give in each unit (the scheduler's maximum interval is 36500 days). */
const LONGEST = {
  1: formatInterval(23 * HOUR), // "23 ชั่วโมง": the widest label
  2: formatInterval(364 * DAY), // "12 เดือน"
  3: formatInterval(36500 * DAY), // "100 ปี"
  4: formatInterval(59 * MIN), // "59 นาที"
} as const;
const NO_WRAP = /(^|\s)(truncate|whitespace-nowrap|whitespace-pre|text-nowrap|text-ellipsis|overflow-hidden|overflow-clip|line-clamp-\d+)(\s|$)/;

describe("RatingBar with the longest labels", () => {
  it("the labels are what formatInterval gives at the end of each unit", () => {
    expect(LONGEST).toEqual({ 1: "23 ชั่วโมง", 2: "12 เดือน", 3: "100 ปี", 4: "59 นาที" });
  });

  it("shows every label and name at 14px, allowed to wrap (no truncation or nowrap anywhere in a button)", () => {
    const { container } = render(<RatingBar labels={LONGEST} onRate={() => {}} />);
    for (const t of [...Object.values(LONGEST), ...Object.values(RATING_LABEL_TH)]) expect(screen.getByText(t).className).toMatch(/(^|\s)text-sm(\s|$)/);
    for (const b of container.querySelectorAll("button")) {
      for (const el of [b, ...b.querySelectorAll("*")]) expect(el.getAttribute("class") ?? "", el.outerHTML.slice(0, 60)).not.toMatch(NO_WRAP);
    }
  });

  it("the buttons stretch to the tallest one in the row: the grid stretches and no button has a fixed height or its own alignment", () => {
    const { container } = render(<RatingBar labels={LONGEST} onRate={() => {}} />);
    const buttons = [...container.querySelectorAll("button")];
    expect(buttons).toHaveLength(4);
    expect(buttons[0].parentElement!.className).toMatch(/(^|\s)grid(\s|$)/);
    expect(buttons[0].parentElement!.className).toMatch(/(^|\s)items-stretch(\s|$)/);
    for (const b of buttons) expect(b.className).not.toMatch(/(^|\s)(h-\S+|max-h-\S+|self-(start|center|end|baseline))(\s|$)/);
  });
});
