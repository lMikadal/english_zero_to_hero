// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkStrictSpelling } from "./strict-spelling";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const run = (ex: Exercise) => checkStrictSpelling(buildContext(data([lessonFile(136, [], [ex])], [vocabFile([vocabItem({ id: "v-cat" })])])));
const dic = (audioText: string, over: object = {}): Exercise => ({ id: exId(136, "listen", 4), type: "dictation", instruction, audioText, strict: true, ...over }) as Exercise;
const tr = (accept: string[], over: object = {}): Exercise => ({ id: exId(136, "write", 3), type: "translate_th_en", instruction, th: "ก", accept, strict: true, ...over }) as Exercise;

describe("strict-spelling (warning): a strict item with a UK/US word must accept both spellings", () => {
  it("warns when the model has colour / kilometres / centre and the other spelling is not accepted", () => {
    for (const ex of [dic("It is two kilometres."), dic("The colour is red."), tr(["The centre is near"]), dic("It is two kilometres.", { accept: ["It is two kilometres"] })]) {
      const out = run(ex);
      expect(out).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "strict-spelling", severity: "warning" });
    }
  });
  it("is quiet when the other spelling is listed, when the item is not strict, and for words outside the table", () => {
    expect(run(dic("It is two kilometres.", { accept: ["It is two kilometers"] }))).toEqual([]);
    expect(run(tr(["The centre is near", "The center is near"]))).toEqual([]);
    expect(run(dic("It is two kilometres.", { strict: undefined }))).toEqual([]);
    expect(run(dic("The bag is red."))).toEqual([]);
  });
});
