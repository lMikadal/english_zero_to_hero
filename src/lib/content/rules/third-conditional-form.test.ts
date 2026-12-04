// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkThirdConditionalForm, checkThirdConditionalMixed } from "./third-conditional-form";
import { checkSecondConditionalForm } from "./unreal-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string, past: string, pp: string) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms: { past, pastParticiple: pp } });
const BANK = [vb("go", "went", "gone"), vb("see", "saw", "seen"), vb("take", "took", "taken"), vb("eat", "ate", "eaten"), vb("know", "knew", "known"), vb("leave", "left", "left"), vb("catch", "caught", "caught"),
  vb("come", "came", "come"), vb("forget", "forgot", "forgotten"), vb("put", "put", "put"), vocabItem({ id: "v-miss", word: "miss", pos: "verb" }), vocabItem({ id: "v-check", word: "check", pos: "verb" })];
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);
const say = (text: string, day = 316): Exercise => ({ id: exId(day, "speak"), type: "repeat_after_me", instruction, text });
const ctxOf = (ex: Exercise, day = 316) => buildContext(data([lessonFile(day, [], [ex])], [vocabFile(BANK)]));

describe("third-conditional-form (error): would in the if clause, and would / could / should have + a past form that is not the participle", () => {
  const run = (t: string) => tags(checkThirdConditionalForm(ctxOf(say(t))));
  it("is an error on If I would have / If I'd have / If I would've + participle", () => {
    for (const t of ["If I would have known, I would have come.", "If Nan would have taken her phone, she would have caught the flight.", "If I'd have left earlier, I would have caught the bus.", "I would have come if I would've known.", "If we wouldn't have missed the bus, we would have arrived on time."]) expect(run(t), t).toEqual(["third-conditional-form:error"]);
  });
  it("is an error on would / wouldn't / 'd / would've / could / should + have + a past form (would have went)", () => {
    for (const t of ["I would have went home.", "She wouldn't have took the bus.", "We'd have ate there.", "I would've saw it.", "He could have came with us.", "If I had known, I would have forgot it."]) expect(run(t), t).toEqual(["third-conditional-form:error"]);
  });
  it("is quiet on the right forms, on would have + a noun, on participles spelled like the past (left, caught, put) and on if you would like", () => {
    for (const t of ["If I had known, I would have come.", "If I'd known, I'd have come.", "I would've gone home.", "She wouldn't have taken the bus.", "If I had left earlier, I would have caught the bus.", "I would have put it in my bag.",
      "If I had a car, I would have more time.", "If you would like some tea, tell me.", "I do not know if he would have come.", "If I had checked my bag, I would not have forgotten my phone."]) expect(run(t), t).toEqual([]);
  });
  it("leaves would have + participle in the if clause to this rule (second-conditional-form still reports would + a verb)", () => {
    const say212 = (t: string) => tags(checkSecondConditionalForm(ctxOf(say(t, 316))));
    expect(say212("If I would have known, I would have come.")).toEqual([]);
    expect(say212("If I would have money, I would buy a car.")).toEqual(["second-conditional-form:error"]);
  });
  it("does not read a grammar card (it shows the wrong form on purpose)", () => {
    const card: Exercise = { id: exId(316, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ผิดบ่อย: If I would have known ✗ → If I had known ✓", examples: [{ en: "If I had known, I would have come.", th: "ข" }], structures: ["third-conditional"] };
    expect(tags(checkThirdConditionalForm(ctxOf(card)))).toEqual([]);
  });
});

describe("third-conditional-mixed (warning): if + had + participle with would + a base verb when the result is in the past too", () => {
  const run = (t: string) => tags(checkThirdConditionalMixed(ctxOf(say(t))));
  it("warns when the sentence talks about a finished past time (yesterday, last ..., ago, that day)", () => {
    for (const t of ["If I had left earlier yesterday, I would catch the bus.", "If Nan had taken her phone last Friday, she would catch the flight.", "If we had checked the time, we would not miss the train that day."]) expect(run(t), t).toEqual(["third-conditional-mixed:warning"]);
  });
  it("is quiet on a real mixed conditional about now, on the third conditional, and with no past time word", () => {
    for (const t of ["If I had studied medicine, I would be a doctor now.", "If I had left earlier yesterday, I would have caught the bus.", "If I had known, I would come.", "If I had a car, I would drive to work."]) expect(run(t), t).toEqual([]);
  });
});
