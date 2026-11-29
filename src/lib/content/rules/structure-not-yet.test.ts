// @vitest-environment node
import { describe, expect, it } from "vitest";
import { STRUCTURE_DETECTORS, structuresIn, type StructureHelpers } from "./structure-not-yet";

const H: StructureHelpers = {
  nouns: new Set(["man", "place", "woman", "book", "friend", "bag", "house", "room", "boy", "day", "city", "cafe"]),
  adjectives: new Set(["big", "small", "tall", "easy", "hard", "important", "tired", "next", "close", "old", "hot", "happy", "difficult"]),
  participles: new Set(["made", "written", "eaten", "seen", "done", "built", "visited", "finished", "left", "gone", "been", "painted", "tired", "hurt", "rescued", "grown", "married", "lost", "closed", "born"]),
};
const ids = (s: string) => structuresIn(s, H).map((x) => x.id);

const POSITIVE: [string, string][] = [
  ["past-continuous", "I was reading when Leo came."], ["past-continuous", "They were not playing football."], ["past-continuous", "She wasn't sleeping."],
  ["there-was-will-be", "There was a crash on the road."], ["there-was-will-be", "There were two cats."], ["there-was-will-be", "There will be a party."],
  ["passive", "The book was written by Ray."], ["passive", "The house is built by a man."],
  ["passive", "No one has been hurt."], ["passive", "Three people have been rescued."], ["passive", "The house has been built."], ["passive", "Rice is grown in Thailand."], ["passive", "The bag is made of paper."],
  ["conditional-if", "If it rains, we stay home."], ["conditional-if", "Go now unless you are tired."],
  ["relative-clause", "The man who lives here is a doctor."], ["relative-clause", "This is the place where we met."], ["relative-clause", "The book that is on the table is mine."], ["relative-clause", "The woman whose bag is red is Ann."],
  ["reported-speech", "He said that he was tired."], ["reported-speech", "She told me a story."], ["reported-speech", "Leo asked if I was ready."],
  ["too-enough", "The bag is too big."], ["too-enough", "He is tall enough."], ["too-enough", "It is big enough."], ["too-enough", "The room is not big enough."],
  ["used-to", "I used to play football."],
  ["could-past-ability", "I could swim when I was six."], ["could-past-ability", "She couldn't walk."], ["could-past-ability", "He was able to walk."],
  ["would-other", "I would go home."], ["would-other", "I'd go home."], ["would-other", "She wouldn't know."],
  ["might-may-shall", "It might rain."], ["might-may-shall", "May I sit here?"], ["might-may-shall", "We may go."], ["might-may-shall", "Shall we go?"],
  ["verb-ing", "Leo enjoys swimming."], ["verb-ing", "Stop talking."], ["verb-ing", "I finished reading."],
  ["adverb-manner", "She walks slowly."], ["adverb-manner", "He speaks quietly."],
  ["as-as", "Leo is as tall as Dan."],
  ["present-continuous-future", "I am meeting Ann on Friday."], ["present-continuous-future", "We are visiting Mali next week."], ["present-continuous-future", "She is leaving tomorrow."],
  ["past-perfect", "I had finished my homework."], ["past-perfect", "She had never seen it."],
  ["contracted-perfect", "He's been to Japan."], ["contracted-perfect", "I've seen it."], ["contracted-perfect", "She's gone home."],
  ["have-got", "I have got a cat."], ["have-got", "She's got a bag."], ["have-got", "I've got a pen."],
  ["phrasal-verb", "Look for your keys."], ["phrasal-verb", "Turn on the light."], ["phrasal-verb", "Pick up the phone."], ["phrasal-verb", "Don't give up."],
  ["question-tag", "It is cold, isn't it?"], ["question-tag", "You like tea, don't you?"],
  ["it-adj-to", "It is easy to learn English."], ["it-adj-to", "It's important to rest."],
];
const NEGATIVE: string[] = [
  "He has been tired.", "She has been married for ten years.", "The shop is closed.", "He was born in May.", "I am married.", "She is lost.", "He has been to Japan.", "It has been a long day.", "We have been busy.", "No one is hurt.", "The bag is red.",
  "I was in the park.", "The morning was nice.", "It was a good book.", "There is a cat.", "Is there a bank?", "There are two cats.",
  "The book is on the table.", "The house is big.", "He is tired.", "The shop is closed by six.", "Go by bus.",
  "Which bag is bigger?", "Who is that man?", "What is the book about?", "Where is the place?", "I know that Leo is ten.", "That is my bag.",
  "I like it too.", "Me too.", "Too much sugar.", "We have enough money.",
  "I would like tea.", "Would you like some tea?", "I'd like a cake.", "Could you help me, please?", "Could I have some water?", "I can swim.",
  "We go in May.", "It is next to the shop.", "It is close to the bank.", "May", "May is hot.", "Leo was born in May.", "My birthday is in May.", "Leo likes swimming.", "I like swimming and reading.", "Go swimming.", "I am enjoying the film.", "He is a quick swimmer.",
  "Leo is as happy.", "She is tall.", "I am reading now.", "It is raining.", "We are going to visit Mali.", "He is going home.", "We are sitting next to the bank.",
  "I had a cat.", "I had to go.", "I had lunch.", "He's tired.", "She's at home.", "He's a doctor.", "It's big.",
  "I have a cat.", "I have been to Japan.", "She has seen it.", "Do you want tea?", "It is easy.", "It is Monday.", "It is time to go.",
  "I get up at six.", "Stand up.", "Wake up.", "Look at the map.", "Turn left.", "Come back soon.",
];

describe("structure-not-yet detectors: every structure the validator should hold back until its week", () => {
  it("has a day and a description for each detector, one detector per id", () => {
    expect(new Set(STRUCTURE_DETECTORS.map((d) => d.id)).size).toBe(STRUCTURE_DETECTORS.length);
    for (const d of STRUCTURE_DETECTORS) { expect(d.day, d.id).toBeGreaterThanOrEqual(151); expect(d.what.length, d.id).toBeGreaterThan(10); }
    expect(STRUCTURE_DETECTORS.find((d) => d.id === "past-continuous")?.day).toBe(176);
    expect(STRUCTURE_DETECTORS.find((d) => d.id === "passive")?.day).toBe(225);
    expect(STRUCTURE_DETECTORS.find((d) => d.id === "reported-speech")?.day).toBe(271);
  });
  it.each(POSITIVE)("%s fires on: %s", (id, sentence) => expect(ids(sentence), sentence).toContain(id));
  it.each(NEGATIVE)("is quiet on: %s", (sentence) => expect(ids(sentence), sentence).toEqual([]));
});
