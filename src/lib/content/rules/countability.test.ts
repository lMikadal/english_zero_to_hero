// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkCountability } from "./countability";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const nouns = [
  vocabItem({ id: "v-rice", word: "rice", countability: "uncountable" }),
  vocabItem({ id: "v-water", word: "water", countability: "uncountable" }),
  vocabItem({ id: "v-money", word: "money", countability: "uncountable" }),
  vocabItem({ id: "v-advice", word: "advice", countability: "uncountable" }),
  vocabItem({ id: "v-homework", word: "homework", countability: "uncountable" }),
  vocabItem({ id: "v-luggage", word: "luggage", countability: "uncountable" }),
  vocabItem({ id: "v-furniture", word: "furniture", countability: "uncountable" }),
  vocabItem({ id: "v-news", word: "news", countability: "uncountable" }),
  vocabItem({ id: "v-rain", word: "rain", countability: "uncountable" }),
  vocabItem({ id: "v-snow", word: "snow", countability: "uncountable" }),
  vocabItem({ id: "v-little", word: "little", pos: "adjective" }),
  vocabItem({ id: "v-bottle", word: "bottle", forms: { plural: "bottles" } }),
  vocabItem({ id: "v-coffee", word: "coffee", countability: "both" }),
  vocabItem({ id: "v-egg", word: "egg", forms: { plural: "eggs" } }),
  vocabItem({ id: "v-chair", word: "chair", forms: { plural: "chairs" } }),
  vocabItem({ id: "v-table", word: "table", forms: { plural: "tables" } }),
  vocabItem({ id: "v-person", word: "person", forms: { plural: "people" } }),
  vocabItem({ id: "v-bus", word: "bus", forms: { plural: "buses" } }),
  vocabItem({ id: "v-park", word: "park" }),
  vocabItem({ id: "v-big", word: "big", pos: "adjective" }),
  vocabItem({ id: "v-sleep-noun", word: "sleep", countability: "uncountable" }),
  vocabItem({ id: "v-sleep", word: "sleep", pos: "verb" }),
];
const say = (text: string): Exercise => ({ id: exId(122, "speak"), type: "repeat_after_me", instruction, text });
const run = (text: string) => checkCountability(buildContext(data([lessonFile(122, [], [say(text)])], [vocabFile(nouns)])));
const rules = (text: string) => run(text).map((p) => `${p.rule}:${p.severity ?? "error"}`);

describe("countability: many / a / plural with the marker of the bank", () => {
  it("many + an uncountable noun is an error (also how many)", () => {
    for (const t of ["I have many money.", "How many water do you drink?", "We don't have many rice.", "There are many advice."]) expect(rules(t), t).toContain("many-uncountable:error");
    for (const t of ["I have many eggs.", "How many eggs?", "Many people are here.", "I have many coffees."]) expect(rules(t).filter((r) => r.startsWith("many-uncountable")), t).toEqual([]);
  });
  it("much + a plural countable noun is an error", () => {
    for (const t of ["I don't have much eggs.", "How much chairs are there?", "Not much people came."]) expect(rules(t), t).toContain("much-plural:error");
    for (const t of ["I don't have much money.", "How much rice?", "Thank you very much.", "How much is it?"]) expect(rules(t).filter((r) => r.startsWith("much-plural")), t).toEqual([]);
  });
  it("much in a plain positive statement is a warning (a lot of is natural); too much / so much / negatives and questions are fine", () => {
    for (const t of ["I have much money.", "She drinks much water."]) expect(rules(t), t).toContain("much-positive:warning");
    for (const t of ["I don't have much money.", "Do you have much money?", "I have too much money.", "We have so much rice.", "I like it very much.", "How much rice is there?", "I have a lot of money."]) expect(rules(t).filter((r) => r.startsWith("much-positive")), t).toEqual([]);
  });
  it("a / an + an uncountable noun is an error, also after an adjective", () => {
    for (const t of ["I eat a rice.", "I need an advice.", "She has a luggage.", "I have a big furniture.", "It is a good news."]) expect(rules(t).filter((r) => r.startsWith("a-uncountable")), t).toHaveLength(1);
    for (const t of ["I eat a coffee.", "I need some advice.", "I have a bottle of water.", "A rice bowl is on the table.", "She has a big bus."]) expect(rules(t).filter((r) => r.startsWith("a-uncountable")), t).toEqual([]);
  });
  it("the plural of an uncountable noun is an error (advices, homeworks, luggages, furnitures, moneys)", () => {
    for (const t of ["I need two advices.", "She has many homeworks.", "Where are the luggages?", "We buy furnitures.", "Moneys are here."]) expect(rules(t).filter((r) => r.startsWith("uncountable-plural")), t).toHaveLength(1);
    for (const t of ["The news is good.", "I need advice.", "I have two coffees.", "Rice is cheap."]) expect(rules(t).filter((r) => r.startsWith("uncountable-plural")), t).toEqual([]);
  });
  it("there is + a plural / there are + a singular or an uncountable noun is an error", () => {
    for (const t of ["There is two chairs.", "There is many eggs.", "There is chairs in the park.", "There are a table.", "There are a park.", "There are some rice.", "There are water.", "There's two eggs.", "Is there two chairs?"]) expect(rules(t).filter((r) => r.startsWith("there-agreement")), t).toHaveLength(1);
    for (const t of ["There is a table and two chairs.", "There are two chairs and a table.", "There is some rice.", "There is a park.", "There are two parks and some water.", "There is water.", "There are eggs.", "There are a lot of eggs.", "There is a lot of rice.", "Are there two chairs?", "There are people.", "There are two buses.", "There's a big park.", "There are no chairs.", "There is no water."]) expect(rules(t).filter((r) => r.startsWith("there-agreement")), t).toEqual([]);
  });
  it("some in a negative and any in a plain positive are warnings (both can be right)", () => {
    for (const t of ["I don't have some money.", "There isn't some rice."]) expect(rules(t), t).toContain("some-any-use:warning");
    for (const t of ["I have any money.", "There is any water."]) expect(rules(t), t).toContain("some-any-use:warning");
    for (const t of ["I don't have any money.", "I have some money.", "Is there any water?", "Do you want some rice?", "There isn't any rice.", "Any day is fine.", "Is there any oil", "Do you have any money", "Are there some eggs"]) expect(rules(t).filter((r) => r.startsWith("some-any-use")), t).toEqual([]);
  });
  it("unmarked nouns are never reported as uncountable", () => {
    expect(rules("I have a park. There are two parks. I have many parks.")).toEqual([]);
  });
});

describe("countability: false positives from the week 18 review", () => {
  it("uncountable-plural does not read a verb after and as a plural when the bank also has the verb (He goes to bed and sleeps; week 47 adds the noun sleep)", () => {
    expect(rules("He goes to bed and sleeps.").filter((r) => r.startsWith("uncountable-plural"))).toEqual([]);
    expect(rules("Give advice to a friend who sleeps badly.").filter((r) => r.startsWith("uncountable-plural"))).toEqual([]);
    expect(rules("We had good sleeps.").filter((r) => r.startsWith("uncountable-plural"))).toHaveLength(1);
  });
  it("uncountable-plural does not read a verb as a plural (It rains, It snows, Mali waters the garden)", () => {
    for (const t of ["It rains in July.", "It snows in winter.", "Mali waters the garden.", "She always waters the park.", "It never rains here.", "Dan sometimes waters the park."]) expect(rules(t).filter((r) => r.startsWith("uncountable-plural")), t).toEqual([]);
    for (const t of ["I need two advices.", "We buy furnitures.", "She has many homeworks.", "Leo's homeworks are here.", "Rose’s furnitures are new.", "It is Dan's luggages."]) expect(rules(t).filter((r) => r.startsWith("uncountable-plural")), t).toHaveLength(1);
  });
  it("a-uncountable allows a little, a bit of, a lot of and a container of", () => {
    for (const t of ["I have a little money.", "I have a little rice.", "I need a little advice.", "I have a bit of rice.", "There is a lot of rice.", "I have a bottle of water.", "A little rain is fine."]) expect(rules(t).filter((r) => r.startsWith("a-uncountable")), t).toEqual([]);
    for (const t of ["I eat a rice.", "I need an advice."]) expect(rules(t).filter((r) => r.startsWith("a-uncountable")), t).toHaveLength(1);
  });
  it("there-agreement lets one be part of a larger number or 'one or two'", () => {
    for (const t of ["There are one hundred people.", "There are one or two eggs.", "There are one thousand chairs.", "There are twenty-one eggs.", "There is one egg."]) expect(rules(t).filter((r) => r.startsWith("there-agreement")), t).toEqual([]);
    for (const t of ["There are one egg.", "There is one hundred people."]) expect(rules(t).filter((r) => r.startsWith("there-agreement")), t).toHaveLength(1);
  });
});

describe("countability: a word that is an uncountable noun AND a verb (rain, v-rain + v-rain-verb)", () => {
  const bank = [vocabItem({ id: "v-rain", word: "rain", pos: "noun", countability: "uncountable" }), vocabItem({ id: "v-rain-verb", word: "rain", pos: "verb" }), vocabItem({ id: "v-homework", word: "homework", pos: "noun", countability: "uncountable" })];
  const fill = (answer: string[]): Exercise => ({ id: exId(197, "write"), type: "fill_blank", instruction, text: "If it ___ tomorrow, I ___ stay home.", answer });
  const go = (ex: Exercise) => checkCountability(buildContext(data([lessonFile(197, [], [ex])], [vocabFile(bank)]))).map((p) => p.rule);
  it("the verb form alone as a fill_blank answer is not a plural noun", () => {
    expect(go(fill(["rains", "will"]))).toEqual([]);
    expect(go(say("It rains every day."))).toEqual([]);
  });
  it("a plural of an uncountable noun that has no verb entry is still an error, alone or in a sentence", () => {
    expect(go(fill(["homeworks", "will"]))).toEqual(["uncountable-plural"]);
    expect(go(say("We had heavy rains."))).toEqual(["uncountable-plural"]);
  });
});

