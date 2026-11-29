// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkPossessivePairAccept } from "./possessive-pair-accept";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const tr = (th: string, accept: string[]): Exercise => ({ id: exId(135, "write", 4), type: "translate_th_en", instruction, th, accept }) as Exercise;
const run = (ex: Exercise) => checkPossessivePairAccept(buildContext(data([lessonFile(135, [], [ex])], [vocabFile([vocabItem({ id: "v-cat" })])])));

describe("possessive-pair-accept (warning): 'The X is ours' with a Thai นี้ also accepts 'This is our X'", () => {
  it("warns when the pair is missing", () => {
    for (const [th, accept] of [["รถคันนี้เป็นของเรา", ["The car is ours", "This car is ours"]], ["กระเป๋าใบนี้เป็นของฉัน", ["This bag is mine"]], ["บ้านหลังนี้เป็นของพวกเขา", ["The house is theirs"]]] as const) {
      const out = run(tr(th, [...accept]));
      expect(out, th).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "possessive-pair-accept", severity: "warning" });
    }
  });
  it("is quiet with the pair, without นี้, and for other answers", () => {
    expect(run(tr("รถคันนี้เป็นของเรา", ["The car is ours", "This is our car"]))).toEqual([]);
    expect(run(tr("กระเป๋าใบนี้เป็นของฉัน", ["This bag is mine", "This is my bag"]))).toEqual([]);
    expect(run(tr("รถเป็นของเรา", ["The car is ours"]))).toEqual([]);
    expect(run(tr("ฉันมีกระเป๋านี้", ["I have this bag"]))).toEqual([]);
  });
});
