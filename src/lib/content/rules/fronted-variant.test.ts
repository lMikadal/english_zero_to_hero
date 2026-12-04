// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkFrontedVariant, frontedVariants } from "./fronted-variant";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const arrange = (answer: string, accept?: string[]): Exercise => ({ id: exId(1, "write"), type: "arrange_words", instruction, words: answer.split(" "), answer, ...(accept ? { accept } : {}) });
const translate = (accept: string[]): Exercise => ({ id: exId(1, "write", 2), type: "translate_th_en", instruction, th: "ก", accept });
const bank = [vocabItem({ id: "v-go", word: "go", pos: "verb" }), vocabItem({ id: "v-open", word: "open", pos: "verb" }), vocabItem({ id: "v-school", word: "school" })];
const run = (ex: Exercise) => checkFrontedVariant(buildContext(data([lessonFile(1, [], [ex])], [vocabFile(bank)])));
const variants = (s: string) => frontedVariants(s).map((v) => v.variant);

describe("frontedVariants: the sentence with a frontable element first", () => {
  it("sometimes / usually move to the front; the first word loses its capital unless it is I or a name", () => {
    expect(variants("We sometimes watch a film")).toEqual(["Sometimes we watch a film"]);
    expect(variants("Nan usually takes a train to school")).toEqual(["Usually Nan takes a train to school"]);
    expect(variants("I sometimes watch TV")).toEqual(["Sometimes I watch TV"]);
    expect(variants("She is usually late")).toEqual(["Usually she is late"]);
  });
  it("a trailing time or place phrase moves to the front", () => {
    expect(variants("I walk to school every day")).toEqual(["Every day I walk to school"]);
    expect(variants("I sing and dance every week")).toEqual(["Every week I sing and dance"]);
    expect(variants("My son plays football after school")).toEqual(["After school my son plays football"]);
    expect(variants("I play a game after dinner")).toEqual(["After dinner I play a game"]);
    expect(variants("I swim at the weekend")).toEqual(["At the weekend I swim"]);
    expect(variants("She drinks tea in the morning")).toEqual(["In the morning she drinks tea"]);
    expect(variants("We dance on Saturday")).toEqual(["On Saturday we dance"]);
    expect(variants("He eats before bed")).toEqual(["Before bed he eats"]);
  });
  it("never fronts always, never or often, and demands nothing when the element already starts the sentence", () => {
    for (const s of ["She always drinks tea", "I never drink coffee", "He often works late", "Sometimes I watch TV", "Every day I walk to school", "After school I play"]) expect(variants(s), s).toEqual([]);
  });
  it("skips questions, imperatives, a comma or and/but/or before the adverb, look after, and a phrase inside a noun phrase", () => {
    for (const s of ["Do you sometimes watch TV", "How often do you walk every day", "Is she usually late", "Go home after school", "Open the door every day", "Please go after school",
      "I run and sometimes swim", "We eat, and we sometimes cook", "I look after my baby", "The class before lunch is big", "What do you do after school"]) expect(variants(s), s).toEqual([]);
  });
});

describe("frontedVariants never suggests a sentence with another meaning", () => {
  it("skips an adverb after not / n't (not usually is not the same as usually not)", () => {
    for (const s of ["I do not usually eat meat", "She does not sometimes watch TV", "We don't usually walk", "He doesn't sometimes cook"]) expect(variants(s), s).toEqual([]);
  });
  it("a trailing after/before phrase is not fronted when the verb takes an object the phrase can modify (like, love, have, want ...)", () => {
    for (const s of ["I like the class after lunch", "She loves the game after dinner", "We have a class after lunch", "He wants a snack before bed", "They need a rest after work"]) expect(variants(s), s).toEqual([]);
  });
  it("but it is still fronted after an activity verb with an object: plays football, play a game, eats dinner", () => {
    expect(variants("My son plays football after school")).toEqual(["After school my son plays football"]);
    expect(variants("I play a game after dinner")).toEqual(["After dinner I play a game"]);
    expect(variants("She eats dinner before bed")).toEqual(["Before bed she eats dinner"]);
  });
  it("never fronts before / after + a pronoun alone (before this one, after that, before it): the pronoun needs the sentence before it", () => {
    for (const s of ["The old boat had survived many storms before this one", "I went home after that", "We ate lunch before it", "She called me after them"]) expect(variants(s), s).toEqual([]);
    expect(variants("The old boat had survived many storms before the war")).toEqual(["Before the war the old boat had survived many storms"]);
  });
  it("keeps the capital of a name that is not in PROPER_NAMES; lowers only function words and known words", () => {
    expect(variants("London sometimes feels cold")).toEqual(["Sometimes London feels cold"]);
    expect(variants("Somchai walks to school every day")).toEqual(["Every day Somchai walks to school"]);
    expect(variants("My mother sometimes cooks")).toEqual(["Sometimes my mother cooks"]);
    expect(frontedVariants("Mothers sometimes cook", undefined, new Set(["mothers"])).map((v) => v.variant)).toEqual(["Sometimes mothers cook"]);
  });
});

describe("fronted-variant (warning): the fronted sentence must be accepted", () => {
  it("flags the incident items, naming the exercise and the sentence to add", () => {
    const out = run(arrange("We sometimes watch a film"));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "fronted-variant", severity: "warning", file: "content/lessons/day-001.json", id: "d001-write-01" });
    expect(out[0].message).toContain('"We sometimes watch a film"');
    expect(out[0].message).toContain('"Sometimes we watch a film"');
    expect(out[0].message).toContain("accept");
    expect(run(translate(["I walk to school every day"]))[0].message).toContain('"Every day I walk to school"');
  });
  it("is satisfied by the variant in accept (case and commas ignored), also for translate_th_en", () => {
    expect(run(arrange("We sometimes watch a film", ["Sometimes we watch a film"]))).toEqual([]);
    expect(run(arrange("My son plays football after school", ["After school, my son plays football"]))).toEqual([]);
    expect(run(translate(["I play a game after dinner", "After dinner I play a game"]))).toEqual([]);
  });
  it("looks at every accepted sentence and reports the exercise once", () => {
    expect(run(translate(["I play a game after dinner", "I play games after dinner"]))).toHaveLength(1);
    expect(run(translate(["After dinner I play a game", "I play a game after dinner", "After dinner I play games", "I play games after dinner"]))).toEqual([]);
  });
  it("does not look at dictation, fill_blank or sentences that need nothing", () => {
    const dict: Exercise = { id: exId(1, "listen"), type: "dictation", instruction, audioText: "We sometimes watch a film" };
    expect(run(dict)).toEqual([]);
    expect(run(arrange("She always drinks tea"))).toEqual([]);
  });
});

describe("frontedVariants (week 44): a time phrase after although / so that / because / in order to may belong to that clause", () => {
  it("does not front a trailing time phrase in a sentence with although, so that, because or in order to", () => {
    for (const s of ["I charge my tablet every night so that it is ready in the morning", "Although Ray does not like technology, he uses a smart phone every day", "Ray uses a smart phone although he does not like it every day",
      "I go to bed early because I work in the morning", "I leave early in order to get a seat every day"]) expect(variants(s), s).toEqual([]);
  });
  it("still fronts it in a plain sentence", () => {
    expect(variants("I charge my tablet every night")).toEqual(["Every night I charge my tablet"]);
  });
});

describe("frontedVariants (week 44): a time phrase after a clause with but or so (= so that) is not fronted", () => {
  it("does not front it after , but ... or so + subject", () => {
    for (const s of ["Ray does not like technology, but he uses a smart phone every day", "I charge my tablet every night so it is ready in the morning"]) expect(variants(s), s).toEqual([]);
  });
});

describe("frontedVariants (review PR 118): two sentences joined by However are not fronted as one", () => {
  it("does not front a time phrase after However", () => {
    expect(variants("Ray does not like technology. However, he uses a smart phone every day")).toEqual([]);
  });
});

describe("frontedVariants (week 45): a sentence with despite / in spite of is not fronted (the phrase may come first)", () => {
  it("does not build Every morning despite ..., Ray walks", () => {
    for (const s of ["Despite the hot weather, Ray walks every morning", "In spite of the hot weather, many volunteers come to help every year", "Ray walks every morning despite the hot weather"]) expect(variants(s), s).toEqual([]);
  });
});
