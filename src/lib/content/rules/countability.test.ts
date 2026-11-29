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
  vocabItem({ id: "v-coffee", word: "coffee", countability: "both" }),
  vocabItem({ id: "v-egg", word: "egg", forms: { plural: "eggs" } }),
  vocabItem({ id: "v-chair", word: "chair", forms: { plural: "chairs" } }),
  vocabItem({ id: "v-table", word: "table", forms: { plural: "tables" } }),
  vocabItem({ id: "v-person", word: "person", forms: { plural: "people" } }),
  vocabItem({ id: "v-bus", word: "bus", forms: { plural: "buses" } }),
  vocabItem({ id: "v-park", word: "park" }),
  vocabItem({ id: "v-big", word: "big", pos: "adjective" }),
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
