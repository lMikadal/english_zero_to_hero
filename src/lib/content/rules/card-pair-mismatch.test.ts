// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkCardPairMismatch } from "./card-pair-mismatch";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const note = (bodyTh: string): Exercise => ({ id: exId(86, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh, examples: [{ en: "Can I sit?", th: "ก" }], structures: ["can-request"] }) as Exercise;
const run = (body: string) => checkCardPairMismatch(buildContext(data([lessonFile(86, [], [note(body)])], [vocabFile([vocabItem({ id: "v-cat" })])])));

describe("card-pair-mismatch (error): the ✓ side corrects the SAME sentence as the ✗ side", () => {
  it("flags a pair whose two sides share fewer than half of their words", () => {
    const out = run("ผิดบ่อย: Can I to sit here? ✗ → Can I open the window? ✓");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "card-pair-mismatch", id: "d086-listen-01" });
    expect(out[0].message).toContain("Can I to sit here?");
  });
  it("is quiet when the ✓ is the corrected form of the same sentence", () => {
    for (const b of ["ผิดบ่อย: Can I to sit here? ✗ → Can I sit here? ✓", "ผิดบ่อย: Yesterday I goed ✗ → Yesterday I went ✓ และ We eated rice ✗ → We ate rice ✓", "ผิดบ่อย: Leo reading ✗ → Leo is reading ✓", "ผิดบ่อย: No, I not ✗ / No, she don't ✗ → No, I don't ✓ / No, she doesn't ✓"]) expect(run(b), b).toEqual([]);
  });
  it("flags a ✓ that adds or removes a negation (never / not / n't / no): the correction must keep the meaning", () => {
    for (const b of ["ผิดบ่อย: I have ever been to Japan ✗ → I have never been to Japan ✓", "ผิดบ่อย: I don't like tea ✗ → I like tea ✓", "ผิดบ่อย: She has no cat ✗ → She has a cat ✓"]) {
      const out = run(b);
      expect(out, b).toHaveLength(1);
      expect(out[0].message).toContain("negation");
    }
  });
  it("is quiet when both sides are negative or both positive", () => {
    for (const b of ["ผิดบ่อย: I don't can swim ✗ → I can't swim ✓", "ผิดบ่อย: I have never went ✗ → I have never gone ✓", "ผิดบ่อย: I have ever been to Japan ✗ → I have been to Japan ✓"]) expect(run(b), b).toEqual([]);
  });
  it("a card without a pair is not read", () => {
    expect(run("ใช้บอกความสามารถ")).toEqual([]);
  });
});
