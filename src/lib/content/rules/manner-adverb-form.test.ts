// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkMannerAdverbForm } from "./manner-adverb-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const adj = (word: string, adverb: string) => vocabItem({ id: `v-${word}`, word, pos: "adjective", forms: { comparative: `${word}er`, superlative: `${word}est`, adverb } });
const bank = [adj("careful", "carefully"), adj("quick", "quickly"), adj("good", "well"), adj("hard", "hard"), adj("fast", "fast"), adj("expensive", "expensively"), adj("big", "bigly")];
const say = (text: string): Exercise => ({ id: exId(170, "speak"), type: "repeat_after_me", instruction, text });
const run = (text: string) => checkMannerAdverbForm(buildContext(data([lessonFile(170, [], [say(text)])], [vocabFile(bank)])));
const rules = (t: string) => run(t).map((p) => `${p.rule}:${p.severity ?? "error"}`);

describe("manner-adverb-form (error): the classic mistakes with adverbs of manner and with too / enough", () => {
  it("an adjective after a manner verb where the adverb differs, and the made-up adverbs", () => {
    for (const t of ["He drives careful.", "She speaks quick.", "He walks careful to school.", "She sings good.", "He runs more fastly.", "She plays goodly.", "He works hardly.", "He speaks more good.", "She runs more fast."]) expect(rules(t), t).toContain("manner-adverb-form:error");
  });
  it("is quiet for the right forms, for be / noun phrases and for flat adverbs", () => {
    for (const t of ["He drives carefully.", "She speaks quickly.", "She sings well.", "He works hard.", "He runs fast.", "He is careful.", "He drives a careful boy.", "It is a quick answer.", "She runs faster.", "She sings better.", "He hardly ever drives.", "She runs more quickly.", "He drives more carefully."]) expect(rules(t).filter((r) => r.startsWith("manner-adverb-form")), t).toEqual([]);
  });
  it("too much + adjective, enough + adjective and too + adjective + enough are errors; enough + noun and too much + noun are fine", () => {
    for (const t of ["The bag is too much expensive.", "The bag is enough big.", "The bag is too big enough.", "It is enough expensive."]) expect(rules(t), t).toContain("too-enough-form:error");
    for (const t of ["The bag is too expensive.", "The bag is big enough.", "We have enough money.", "There is too much money.", "It is too big to carry.", "Not enough time."]) expect(rules(t).filter((r) => r.startsWith("too-enough-form")), t).toEqual([]);
  });
  it("sings good as an extra accepted answer is fine (US informal)", () => {
    const ex = { id: exId(170, "write", 3), type: "translate_th_en", instruction, th: "ก", accept: ["She sings well", "She sings good"] } as Exercise;
    expect(checkMannerAdverbForm(buildContext(data([lessonFile(170, [], [ex])], [vocabFile(bank)])))).toEqual([]);
  });
});
