// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkHavePolicyAccepts } from "./have-policy-accepts";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const tr = (day: number, n: number, th: string, accept: string[]): Exercise => ({ id: exId(day, "write", n), type: "translate_th_en", instruction, th, accept }) as Exercise;
const run = (...items: [number, Exercise][]) => {
  const days = [...new Set(items.map(([d]) => d))];
  return checkHavePolicyAccepts(buildContext(data(days.map((d) => lessonFile(d, [], items.filter(([x]) => x === d).map(([, e]) => e))), [vocabFile([vocabItem({ id: "v-cat" })])])));
};

describe("have-policy-accepts (warning): once a มี translation accepts have / has, the negatives and questions of the week do too", () => {
  it("warns for a negative and a question without the have form when the positive of the week has one", () => {
    const out = run(
      [120, tr(120, 3, "ในห้องมีโต๊ะ", ["There is a table in the room", "The room has a table"])],
      [121, tr(121, 4, "ไม่มีเนยเลย", ["There isn't any butter"])],
      [121, tr(121, 5, "มีน้ำมันไหม", ["Is there any oil"])],
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ rule: "have-policy-accepts", severity: "warning" });
    expect(out.map((p) => p.id)).toEqual(["d121-write-04", "d121-write-05"]);
  });
  it("is quiet when the negatives and questions have the parallel forms", () => {
    expect(run(
      [120, tr(120, 3, "ในห้องมีโต๊ะ", ["There is a table in the room", "The room has a table"])],
      [121, tr(121, 4, "ไม่มีเนยเลย", ["There isn't any butter", "We don't have any butter"])],
      [121, tr(121, 5, "มีน้ำมันไหม", ["Is there any oil", "Do we have any oil"])],
    )).toEqual([]);
  });
  it("is quiet when no มี translation of the week accepts a have form, for a positive without it, and across weeks", () => {
    expect(run([121, tr(121, 4, "ไม่มีเนยเลย", ["There isn't any butter"])], [121, tr(121, 3, "มีนม", ["There is some milk"])])).toEqual([]);
    expect(run([120, tr(120, 3, "ในห้องมีโต๊ะ", ["There is a table", "The room has a table"])], [121, tr(121, 3, "มีนมอยู่บ้าง", ["There is some milk"])])).toEqual([]);
    expect(run([126, tr(126, 3, "ในห้องมีโต๊ะ", ["There is a table", "The room has a table"])], [127, tr(127, 4, "ไม่มีเนยเลย", ["There isn't any butter"])])).toEqual([]);
  });
  it("only reads items whose answers are there is / there are forms", () => {
    expect(run([120, tr(120, 3, "ฉันมีพี่ชาย", ["I have a brother"])], [121, tr(121, 4, "ฉันไม่มีพี่สาว", ["I don't have a sister"])])).toEqual([]);
  });
});
