// Rule jigsaw-lesson: a word picture's fromDay lesson exists and teaches that word as a new word (its `vocab` list).
import { describe, expect, it } from "vitest";
import type { LoadedPicture } from "../loader";
import { buildContext } from "./context";
import { checkJigsawLessons, JIGSAW_LESSON_RULE } from "./jigsaw";
import { lessonFile, vocabFile, vocabItem } from "./test-support";

const frame = { d: "M 10 10 H 290 V 290 H 10 Z", stroke: "fg", fill: "none", width: 3 } as const;
const pic = (n: number, word: string, fromDay: number): LoadedPicture => ({
  file: `content/jigsaw/${String(n).padStart(3, "0")}-${word.replace(/ /g, "-")}.json`,
  picture: { n, word, meaningTh: "ภาพ", fromDay, shapes: [frame] },
});
const bank = vocabFile([vocabItem({ id: "v-cat", word: "cat" }), vocabItem({ id: "v-dog", word: "dog" }), vocabItem({ id: "v-ice-cream", word: "Ice cream" })]);
const lessons = [lessonFile(1, ["v-cat"], []), lessonFile(2, ["v-dog", "v-ice-cream"], [])];
const run = (pictures: LoadedPicture[]) => checkJigsawLessons(buildContext({ lessons, vocab: [bank], pictures }));

describe("rule jigsaw-lesson", () => {
  it("accepts words taught as new words on their fromDay (the bank word compared in lower case)", () => {
    expect(run([pic(1, "cat", 1), pic(2, "dog", 2), pic(3, "ice cream", 2)])).toEqual([]);
  });
  it("reports a fromDay with no lesson file", () => {
    const out = run([pic(1, "cat", 9)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ file: "content/jigsaw/001-cat.json", rule: JIGSAW_LESSON_RULE });
    expect(out[0].message).toMatch(/fromDay 9.*no lesson/);
  });
  it("reports a word that is not in that lesson's vocab, naming the day that does teach it", () => {
    const out = run([pic(1, "dog", 1)]);
    expect(out).toHaveLength(1);
    expect(out[0].message).toMatch(/"dog" is not a new word of day 1.*day 2/);
  });
  it("reports a word no lesson teaches", () => {
    expect(run([pic(1, "fish", 1)])[0].message).toMatch(/"fish" is not a new word of day 1.*no lesson teaches it/);
  });
  it("only the lesson's own new words count, not a word used in an exercise", () => {
    expect(run([pic(1, "cat", 2)])[0].message).toMatch(/"cat" is not a new word of day 2.*day 1/);
  });
});
