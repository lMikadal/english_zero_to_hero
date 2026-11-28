// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkRequestFillBlank } from "./request-fill-blank";
import { data, exId, lessonFile, vocabFile, vocabItem } from "./test-support";

const fb = (th: string, text: string, answer: string[]): Exercise => ({ id: exId(90, "write", 2), type: "fill_blank", instruction: { th }, text, answer }) as Exercise;
const run = (ex: Exercise) => checkRequestFillBlank(buildContext(data([lessonFile(90, [], [ex])], [vocabFile([vocabItem({ id: "v-cat" })])])));

describe("request-fill-blank (warning): a request with a blank for can / could needs a hint that decides which", () => {
  it("warns when the blank is can / could in a polite request and the hint has no สุภาพ", () => {
    const out = run(fb("เติมคำ (ขอ; ได้เลย)", "___ I have a dessert, please? Sure!", ["Could"]));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "request-fill-blank", severity: "warning" });
    expect(run(fb("เติมคำ", "___ you pass me the salt, please?", ["Can"]))).toHaveLength(1);
  });
  it("a bare สุภาพ is not the cue (it does not say which of Can and Could)", () => {
    expect(run(fb("เติมคำ (ขอแบบสุภาพ; ได้เลย)", "___ I have a dessert, please? Sure!", ["Could"]))).toHaveLength(1);
  });
  it("is quiet when the hint says สุภาพที่สุด or names Could, for an ability question, and for other answers", () => {
    expect(run(fb("เติมคำ (ขอแบบสุภาพที่สุด; ได้เลย)", "___ I have a dessert, please? Sure!", ["Could"]))).toEqual([]);
    expect(run(fb("เติมคำ (Could สุภาพกว่า)", "___ I have a dessert, please? Sure!", ["Could"]))).toEqual([]);
    expect(run(fb("เติมคำ (can ใช้ถามและตอบ)", "___ you swim? Yes, I ___.", ["Can", "can"]))).toEqual([]);
    expect(run(fb("เติมคำ", "Excuse ___. Could you pass ___ the salt, please?", ["me", "me"]))).toEqual([]);
  });
});
