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
  ["there-was-will-be", "There was a crash on the road."], ["there-was-will-be", "There were two cats."], ["there-was-will-be", "There will be a party."],
  ["passive", "No one has been hurt."], ["passive", "Three people have been rescued."], ["passive", "The house has been built."], 
  ["bare-quote-command", "The referee says stop."], ["bare-quote-command", "The teacher said wait."],
  ["non-defining-relative", "My friend, who lives in Chiang Mai, is a nurse."], ["non-defining-relative", "Leo, who is nine, likes chess."], ["non-defining-relative", "The house, which is old, is big."],
  ["reported-speech", "He said that he was tired."], ["reported-speech", "She told me that she was late."], ["reported-speech", "Leo asked if I was ready."],
  ["shall", "Shall we go?"], ["shall", "Shall I help you?"],
  ["perfect-modal", "He must have been tired."], ["perfect-modal", "She might have gone home."], ["perfect-modal", "It can't have been the cat."], ["perfect-modal", "You should have visited Mali."], ["perfect-modal", "They may not have seen it."],
  ["past-perfect", "I had finished my homework."], ["past-perfect", "She had never seen it."],
  ["contracted-perfect", "He's been to Japan."], ["contracted-perfect", "I've seen it."], ["contracted-perfect", "She's gone home."],
  ["have-got", "I have got a cat."], ["have-got", "She's got a bag."], ["have-got", "I've got a pen."],
  ["question-tag", "It is cold, isn't it?"], ["question-tag", "You like tea, don't you?"],
  ["it-adj-to", "It is easy to learn English."], ["it-adj-to", "It's important to rest."],
];
const NEGATIVE: string[] = [
  "He has been tired.", "She has been married for ten years.", "The shop is closed.", "He was born in May.", "I am married.", "She is lost.", "He has been to Japan.", "It has been a long day.", "We have been busy.", "No one is hurt.", "The bag is red.",
  "Rose says yes.", "The referee stops the match.", "The referee says: Stop!", "Say hello.",
  "I was in the park.", "The morning was nice.", "It was a good book.", "There is a cat.", "Is there a bank?", "There are two cats.",
  "The book is on the table.", "The house is big.", "He is tired.", "The shop is closed by six.", "Go by bus.",
  "Which bag is bigger?", "Who is that man?", "What is the book about?", "Where is the place?", "I know that Leo is ten.", "That is my bag.",
  "I like it too.", "Me too.", "We have enough money.",
  "I would like tea.", "Would you like some tea?", "I'd like a cake.", "Could you help me, please?", "Could I have some water?", "I can swim.",
  "We go in May.", "It is next to the shop.", "It is close to the bank.", "May", "May is hot.", "Leo was born in May.", "My birthday is in May.", "Leo likes swimming.", "I like swimming and reading.", "Go swimming.", "I am enjoying the film.", "He is a quick swimmer.",
  "Leo is as happy.", "She is tall.", "I am reading now.", "It is raining.", "We are going to visit Mali.", "He is going home.", "We are sitting next to the bank.",
  "I had a cat.", "I had to go.", "I had lunch.", "He's tired.", "She's at home.", "He's a doctor.", "It's big.",
  "I have a cat.", "I have been to Japan.", "She has seen it.", "Do you want tea?", "It is easy.", "It is Monday.", "It is time to go.",
  "It might rain.", "May I sit here?", "We may go.", "He must be tired.", "You must have a ticket.", "I would have a big house.", "She might have a cold.",
  "I get up at six.", "Stand up.", "Wake up.", "Look at the map.", "Turn left.", "Come back soon.",
];

describe("structure-not-yet detectors: every structure the validator should hold back until its week", () => {
  it("has a day and a description for each detector, one detector per id", () => {
    expect(new Set(STRUCTURE_DETECTORS.map((d) => d.id)).size).toBe(STRUCTURE_DETECTORS.length);
    for (const d of STRUCTURE_DETECTORS) { expect(d.day, d.id).toBeGreaterThanOrEqual(151); expect(d.what.length, d.id).toBeGreaterThan(10); }
    // the present passive (225), as ... as (220), the past passive (232) and who / which / that relatives (239, 240) are ERROR gates of grammar-not-yet;
    // this detector keeps the perfect passive (phase 4) and non-defining relatives (phase 4); where / whose relatives (246) and the phrasal verbs of the bank (253, 254) are ERROR gates of grammar-not-yet since weeks 36-37
    expect(STRUCTURE_DETECTORS.find((d) => d.id === "passive")?.day).toBe(271);
    expect(STRUCTURE_DETECTORS.filter((d) => d.id === "as-as" || d.id === "relative-clause")).toEqual([]);
    expect(STRUCTURE_DETECTORS.filter((d) => d.id === "relative-where-whose" || d.id === "phrasal-verb")).toEqual([]);
    expect(STRUCTURE_DETECTORS.find((d) => d.id === "non-defining-relative")?.day).toBe(271);
    expect(ids("Rice is grown in Thailand.")).toEqual([]);
    expect(ids("The bridge was built in 1900.")).toEqual([]);
    expect(ids("The book was written by Ray.")).toEqual([]);
    expect(ids("The man who lives here is a doctor.")).toEqual([]);
    expect(ids("The house has been built.")).toContain("passive");
    expect(STRUCTURE_DETECTORS.find((d) => d.id === "reported-speech")?.day).toBe(271);
    // might / may (260) are ERROR gates of grammar-not-yet since week 38 (modals-deduction); shall and the perfect modals (must have been) stay phase 4
    expect(STRUCTURE_DETECTORS.filter((d) => d.id === "might-may-shall")).toEqual([]);
    expect(STRUCTURE_DETECTORS.find((d) => d.id === "shall")?.day).toBe(271);
    expect(STRUCTURE_DETECTORS.find((d) => d.id === "perfect-modal")?.day).toBe(271);
    // conditionals (190, 197) and the present continuous for the future (198) are ERROR gates of grammar-not-yet since weeks 28-29, not warnings here
    expect(STRUCTURE_DETECTORS.filter((d) => d.id === "conditional-if" || d.id === "present-continuous-future")).toEqual([]);
    // would outside would like (204) and could / was able to (211) are ERROR gates of grammar-not-yet since weeks 30-31
    expect(STRUCTURE_DETECTORS.filter((d) => d.id === "would-other" || d.id === "could-past-ability")).toEqual([]);
  });
  it.each(POSITIVE)("%s fires on: %s", (id, sentence) => expect(ids(sentence), sentence).toContain(id));
  it.each(NEGATIVE)("is quiet on: %s", (sentence) => expect(ids(sentence), sentence).toEqual([]));
});
