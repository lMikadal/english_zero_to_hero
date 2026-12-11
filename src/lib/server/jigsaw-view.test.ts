// @vitest-environment node
// The answer of a word picture must never reach the client before the picture is solved (docs/PROGRESS.md section 8).
import { describe, expect, it } from "vitest";
import type { JigsawPicture } from "@/lib/content/jigsaw-schema";
import { toBoardView, toPictureView } from "./jigsaw-view";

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

describe("toBoardView (the board of the CURRENT, unsolved picture: only the opened pieces' drawing, cut on the server)", () => {
  const big: JigsawPicture = { ...picture, shapes: [{ d: "M 20 20 L 280 280", stroke: "fg", fill: "none", width: 4 }, { d: "M 240 20 L 280 60", stroke: "accent", fill: "none", width: 4 }] };

  it("no piece open: no drawing at all, and no answer", () => {
    const view = toBoardView(big, []);
    expect(view).toEqual({ n: 4, pieces: [] });
    const sent = JSON.stringify(view);
    for (const secret of ["umbrella", "brolly", "ร่มกันฝน", "fromDay", "word", "accept", "meaningTh", "M 20 20"]) expect(sent, secret).not.toContain(secret);
  });

  it("one piece open: the drawing of that piece only, in piece order; a shape that lies in a closed piece is not sent", () => {
    const view = toBoardView(big, [4]);
    expect(view.pieces.map((p) => p.piece)).toEqual([4]);
    // the diagonal crosses piece 4; the short stroke lies in piece 2 only
    expect(view.pieces[0].shapes.map((s) => s.stroke)).toEqual(["fg"]);
    expect(JSON.stringify(view)).not.toContain("M 240 20");
  });

  it("several pieces: ascending, whatever order they come in", () => {
    expect(toBoardView(big, [8, 0, 4]).pieces.map((p) => p.piece)).toEqual([0, 4, 8]);
  });
});
