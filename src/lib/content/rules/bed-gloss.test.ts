// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkBedGloss } from "./bed-gloss";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const tr = (th: string, accept: string[]): Exercise => ({ id: exId(143, "write", 4), type: "translate_th_en", instruction, th, accept }) as Exercise;
const run = (ex: Exercise, items = [vocabItem({ id: "v-cat" })]) => checkBedGloss(buildContext(data([lessonFile(143, [], [ex])], [vocabFile(items)])));

describe("bed-gloss (warning): double = เตียงใหญ่, twin = เตียงคู่", () => {
  it("warns when a double room is given the Thai เตียงคู่ (two beds), in a translate item and in a vocab example", () => {
    expect(run(tr("มีห้องเตียงคู่ว่างไหม", ["Is a double room available"]))).toHaveLength(1);
    const item = vocabItem({ id: "v-double", word: "double" });
    item.examples = [{ en: "We have a double room.", th: "เรามีห้องเตียงคู่" }];
    const out = run(tr("ก", ["Hi"]), [item]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "bed-gloss", severity: "warning" });
  });
  it("is quiet for the right pairs", () => {
    expect(run(tr("มีห้องเตียงใหญ่ว่างไหม", ["Is a double room available"]))).toEqual([]);
    expect(run(tr("มีห้องเตียงคู่ว่างไหม", ["Is a twin room available"]))).toEqual([]);
    expect(run(tr("มีห้องเตียงใหญ่ว่างไหม", ["Is a twin room available"]))).toHaveLength(1);
  });
});
