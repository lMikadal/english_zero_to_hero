// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkZeroWhenAccept } from "./conditional-form";
import { checkCouldAbleForm, checkEdIngFeeling, checkSecondConditionalForm } from "./unreal-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const ctxOf = (ex: Exercise, day = 212) => buildContext(data([lessonFile(day, [], [ex])], [vocabFile([vocabItem({ id: "v-go", word: "go", pos: "verb" })])]));
const say = (text: string, n = 1): Exercise => ({ id: exId(212, "speak", n), type: "repeat_after_me", instruction, text });
const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((p) => `${p.rule}:${p.severity ?? "error"}`);

describe("second-conditional-form: would in the if clause (error), If I was you (warning)", () => {
  const run = (t: string) => tags(checkSecondConditionalForm(ctxOf(say(t))));
  it("flags would / wouldn't right after if + subject", () => {
    for (const t of ["If I would have money, I would buy a car.", "If I would be rich, I would travel.", "I would travel if I would have time.", "If Leo wouldn't be tired, he would play.", "If the shop would be open, we would go."]) expect(run(t), t).toEqual(["second-conditional-form:error"]);
  });
  it("is quiet on the right form, on if you would like, and on an indirect question", () => {
    for (const t of ["If I had money, I would buy a car.", "I would travel if I had time.", "If you would like some tea, tell me.", "I do not know if he would come.", "Ask Dan if he would help."]) expect(run(t), t).toEqual([]);
  });
  it("If I was you is a warning (the fixed phrase is If I were you); other was after if is not reported", () => {
    expect(run("If I was you, I would rest.")).toEqual(["if-i-were-form:warning"]);
    for (const t of ["If I were you, I would rest.", "If I was rich, I would travel.", "If he was here, he would help."]) expect(run(t), t).toEqual([]);
  });
});

describe("could-able-form (error) and could-single-achievement (warning)", () => {
  const run = (t: string) => tags(checkCouldAbleForm(ctxOf(say(t))));
  it("could to + verb and able without to are errors", () => {
    for (const t of ["I could to swim when I was six.", "She couldn't to walk.", "He was able open the door.", "We were not able come.", "I am able swim."]) expect(run(t), t).toEqual(["could-able-form:error"]);
    for (const t of ["I could swim when I was six.", "He was able to open the door.", "She is able to help.", "Could you go to the shop?", "I could go to the park every day."]) expect(run(t), t).toEqual([]);
  });
  it("affirmative could for one finished achievement is a warning; couldn't, perception verbs and general ability are fine", () => {
    for (const t of ["Yesterday I could finish my homework.", "Last night we could find the hotel.", "The door was locked. Finally I could open it.", "In the end he could solve it."]) expect(run(t), t).toEqual(["could-single-achievement:warning"]);
    for (const t of ["Yesterday I couldn't finish my homework.", "Last night I could not sleep.", "Yesterday I was able to finish my homework.", "Last night I could hear the rain.", "I could swim when I was six.", "Could you help me yesterday?", "Yesterday I could see the moon."]) expect(run(t), t).toEqual([]);
  });
});

describe("ed-ing-feeling (warning): -ing for a person's feeling, -ed for a thing", () => {
  const run = (t: string, id?: string) => tags(checkEdIngFeeling(ctxOf(id ? { ...say(t), id } : say(t))));
  it("I am boring / I feel tiring / the film was bored", () => {
    for (const t of ["I am boring.", "I am very interesting in science.", "We were exciting.", "I feel tiring.", "She feels boring today.", "The film was bored.", "The lesson is interested."]) expect(run(t), t).toEqual(["ed-ing-feeling:warning"]);
  });
  it("is quiet on the right forms and on a person described by others", () => {
    for (const t of ["I am bored.", "The film is boring.", "I am interested in science.", "He is an interesting man.", "The teacher is interesting.", "It is tiring.", "I am tired.", "My job is boring."]) expect(run(t), t).toEqual([]);
  });
});

describe("second conditional and the older rules", () => {
  it("tenseless-past-prompt does not ask for a past marker: the past form is unreal", async () => {
    const { checkTenselessPastPrompt } = await import("./tenseless-past-prompt");
    const bank = [vocabItem({ id: "v-have", word: "have", pos: "verb", forms: { past: "had", pastParticiple: "had" } }), vocabItem({ id: "v-be", word: "be", pos: "verb", forms: { present: "am / is / are", past: "was / were", pastParticiple: "been" } }), vocabItem({ id: "v-buy", word: "buy", pos: "verb" })];
    const go = (th: string, accept: string[]) => checkTenselessPastPrompt(buildContext(data([lessonFile(204, [], [{ id: exId(204, "write"), type: "translate_th_en", instruction, th, accept }])], [vocabFile(bank)]))).map((p) => p.rule);
    expect(go("สมมติว่าฉันมีเงินเยอะ ฉันจะซื้อบ้าน", ["If I had a lot of money, I would buy a house"])).toEqual([]);
    expect(go("ถ้าฉันเป็นคุณ ฉันจะพัก", ["If I were you, I'd rest"])).toEqual([]);
    expect(go("ฉันมีแมว", ["I had a cat"])).toEqual(["tenseless-past-prompt"]);
    expect(go("ตอนเด็กฉันมีแมว", ["I had a cat when I was a kid"])).toEqual([]); // ตอนเด็ก and ตอน ... ขวบ are past markers
    expect(go("ตอนหกขวบฉันมีแมว", ["I had a cat when I was six"])).toEqual([]);
  });
  it("clause-order-accept reads he'd as he would when a name and its pronoun change places", async () => {
    const { checkClauseOrderAccept } = await import("./conditional-form");
    const tr: Exercise = { id: exId(204, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["If Leo had a plane, he'd fly anywhere", "Leo would fly anywhere if he had a plane"] };
    expect(checkClauseOrderAccept(ctxOf(tr, 204))).toEqual([]);
  });
});

describe("zero-when-accept is not for the second conditional", () => {
  it("a model answer with would is not a zero conditional even when the Thai has ถ้า ... ก็", () => {
    const tr: Exercise = { id: exId(204, "write"), type: "translate_th_en", instruction, th: "สมมติว่าฉันมีเงินล้านบาท ถ้าเป็นอย่างนั้นฉันก็จะซื้อบ้าน", accept: ["If I had a million baht, I would buy a house", "I would buy a house if I had a million baht"] };
    expect(checkZeroWhenAccept(ctxOf(tr, 204))).toEqual([]);
  });
});

describe("could-single-achievement (week 44): could in a so that clause is a purpose, not an achievement", () => {
  const run = (t: string) => tags(checkCouldAbleForm(ctxOf(say(t))));
  it("is quiet on so that + subject + could", () => {
    for (const t of ["Yesterday Rose chose a new password so that she could protect her account.", "Last night I left early so that I could get a seat."]) expect(run(t), t).toEqual([]);
  });
});
