// @vitest-environment node
// The answer of a word picture must never reach the client before the picture is solved (docs/PROGRESS.md section 8).
import { describe, expect, it } from "vitest";
import type { JigsawPicture } from "@/lib/content/jigsaw-schema";
import { toPictureView } from "./jigsaw-view";

const picture: JigsawPicture = {
  n: 4, word: "umbrella", accept: ["brolly"], meaningTh: "ร่มกันฝน", fromDay: 9,
  shapes: [{ d: "M 10 10 H 290 V 290 H 10 Z", stroke: "fg", fill: "none", width: 3 }],
};

describe("toPictureView", () => {
  it("an unsolved picture: n and shapes only; no word, accept, meaning or day anywhere in what is sent", () => {
    const view = toPictureView(picture, false);
    expect(view).toEqual({ n: 4, solved: false, shapes: picture.shapes });
    const sent = JSON.stringify(view);
    for (const secret of ["umbrella", "brolly", "ร่มกันฝน", "fromDay", "word", "accept", "meaningTh"]) expect(sent, secret).not.toContain(secret);
  });
  it("a solved picture: also the word and its Thai meaning (never accept: the screen has no use for it)", () => {
    expect(toPictureView(picture, true)).toEqual({ n: 4, solved: true, word: "umbrella", meaningTh: "ร่มกันฝน", shapes: picture.shapes });
  });
  it("copies the shapes, so a caller cannot change the cached picture", () => {
    const view = toPictureView(picture, false);
    expect(view.shapes).not.toBe(picture.shapes);
  });
});
