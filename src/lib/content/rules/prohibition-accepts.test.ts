// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkProhibitionAccepts } from "./prohibition-accepts";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const tr = (th: string, accept: string[], day = 114): Exercise => ({ id: exId(day, "write", 4), type: "translate_th_en", instruction, th, accept }) as Exercise;
const run = (ex: Exercise, day = 114) => checkProhibitionAccepts(buildContext(data([lessonFile(day, [], [ex])], [vocabFile([vocabItem({ id: "v-cat" })])])));

describe("prohibition-accepts (warning): ห้าม ... must also accept Don't / Do not", () => {
  it("warns when no accepted answer is a Don't / Do not form (from day 114)", () => {
    for (const accept of [["You mustn't run", "You must not run", "You can't run"], ["No running"]]) {
      const out = run(tr("ห้ามวิ่ง", accept));
      expect(out).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "prohibition-accepts", severity: "warning" });
      expect(out[0].message).toContain("Don't");
    }
  });
  it("is quiet with Don't, Do not or Do not + verb in any accepted answer", () => {
    expect(run(tr("ห้ามวิ่ง", ["You mustn't run", "Don't run"]))).toEqual([]);
    expect(run(tr("ห้ามวิ่ง", ["You mustn't run", "Do not run"]))).toEqual([]);
    expect(run(tr("ห้ามข้ามถนนตอนไฟแดง", ["You mustn't cross the road when the light is red", "Don't cross the road when the light is red"]))).toEqual([]);
  });
  it("only reads Thai that starts with ห้าม, and only from day 114", () => {
    expect(run(tr("คุณห้ามวิ่ง", ["You mustn't run"]))).toEqual([]);
    expect(run(tr("ฉันควรไปไหม", ["Should I go"]))).toEqual([]);
    expect(run(tr("ห้ามวิ่ง", ["You can't run"], 100), 100)).toEqual([]);
  });
});
