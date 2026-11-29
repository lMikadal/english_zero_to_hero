// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkInfinitiveForm, checkWantBareVerb } from "./infinitive-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const verbs = [vocabItem({ id: "v-go", word: "go", pos: "verb", forms: { past: "went" } }), vocabItem({ id: "v-swim", word: "swim", pos: "verb" }), vocabItem({ id: "v-visit", word: "visit", pos: "verb" }), vocabItem({ id: "v-play", word: "play", pos: "verb" })];
const say = (text: string): Exercise => ({ id: exId(101, "speak"), type: "repeat_after_me", instruction, text });
const run = (ex: Exercise) => checkInfinitiveForm(buildContext(data([lessonFile(101, [], [ex])], [vocabFile(verbs)])));

describe("infinitive-form (error): the verb after going to / want to / need to / like to is the base form, and going to needs be", () => {
  it("flags a past, -s, -ing or second 'to' after the structure", () => {
    for (const t of ["I am going to went home.", "She is going to goes home.", "She wants to goes home.", "I want to going home.", "He needs to visited Mali.", "We like to swimming.", "I am going to to swim.", "I want to to swim.", "They don't like to played.", "We hope to going.", "She hates to visited."]) {
      const out = run(say(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "infinitive-form" });
    }
  });
  it("flags a missing be before going to + verb", () => {
    for (const t of ["I going to swim.", "He going to visit Mali.", "Leo going to play.", "We going to go home."]) {
      expect(run(say(t)), t).toHaveLength(1);
    }
  });
  it("flags 'not going to' without be, and a noun subject without be", () => {
    for (const t of ["I not going to swim.", "He not going to visit Mali.", "My mother going to swim.", "The passenger going to swim.", "Our neighbour going to go."]) expect(run(say(t)), t).toHaveLength(1);
    for (const t of ["I am not going to swim.", "My mother is going to swim.", "The passengers are not going to swim.", "Is the passenger going to swim?"]) expect(run(say(t)), t).toEqual([]);
  });
  it("is quiet for the right forms, for going to + place and for -ing after like", () => {
    for (const t of ["I am going to swim.", "She is going to visit Mali.", "She wants to go home.", "We like to play.", "He needs to swim.", "I'm going to the market.", "They are going to go.", "Are you going to swim?", "I like swimming.", "He is going home.", "I want to the market.", "Leo's going to visit Mali.", "Rose's going to swim.", "Are Rose and Dan going to swim?", "When are Leo and Nan going to decide?"]) expect(run(say(t)), t).toEqual([]);
    const blank = { id: exId(101, "write", 2), type: "fill_blank", instruction, text: "I ___ going to swim.", answer: ["am"] } as Exercise;
    expect(run(blank)).toEqual([]);
  });
  it("reads every accepted answer", () => {
    const ex = { id: exId(101, "write", 3), type: "translate_th_en", instruction, th: "ก", accept: ["I want to swim", "I want to swims"] } as Exercise;
    expect(run(ex)).toHaveLength(1);
  });
});

describe("want-bare-verb (error): want / need / like + a verb needs to", () => {
  const verbs2 = [vocabItem({ id: "v-play", word: "play", pos: "verb" }), vocabItem({ id: "v-play-noun", word: "play", pos: "noun" }), vocabItem({ id: "v-rain", word: "rain", pos: "noun" }), vocabItem({ id: "v-water", word: "water" }), vocabItem({ id: "v-music", word: "music" }), vocabItem({ id: "v-go", word: "go", pos: "verb" }), vocabItem({ id: "v-buy", word: "buy", pos: "verb" }), vocabItem({ id: "v-eat", word: "eat", pos: "verb" }), vocabItem({ id: "v-help", word: "help", pos: "verb" }), vocabItem({ id: "v-swim", word: "swim", pos: "verb" }), vocabItem({ id: "v-rice", word: "rice" })];
  const runW = (ex: Exercise) => checkWantBareVerb(buildContext(data([lessonFile(101, [], [ex])], [vocabFile(verbs2)])));
  it("flags want / wants / needs / likes + a bare verb", () => {
    for (const t of ["I want go home.", "She needs buy a bag.", "We like eat rice.", "He wanted go.", "They don't want go.", "I want swim.", "I like play."]) {
      const out = runW(say(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "want-bare-verb" });
    }
  });
  it("does not read a sentence with a blank (fill_blank: I want ___ swim)", () => {
    const blank = { id: exId(101, "write", 2), type: "fill_blank", instruction, text: "I want ___ swim.", answer: ["to"] } as Exercise;
    expect(runW(blank)).toEqual([]);
  });
  it("is quiet with to, with a noun, and for verbs that are also nouns (help, swim)", () => {
    for (const t of ["I want to go home.", "She needs to buy a bag.", "We like rice.", "I need help.", "I want a swim.", "We like to eat.", "I want it.", "I like rain.", "I want water.", "I like music.", "I need rest.", "I need work.", "We need sleep."]) expect(runW(say(t)), t).toEqual([]);
  });
});
