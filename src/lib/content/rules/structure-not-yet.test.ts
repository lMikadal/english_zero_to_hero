// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEVER_DAY, PHASE_4_DAY, STRUCTURE_DETECTORS, structuresIn, type StructureHelpers } from "./structure-not-yet";

const H: StructureHelpers = {
  nouns: new Set(["man", "place", "woman", "book", "friend", "bag", "house", "room", "boy", "day", "city", "cafe"]),
  adjectives: new Set(["big", "small", "tall", "easy", "hard", "important", "tired", "next", "close", "old", "hot", "happy", "difficult"]),
  participles: new Set(["made", "written", "eaten", "seen", "done", "built", "visited", "finished", "left", "gone", "been", "painted", "tired", "hurt", "rescued", "grown", "married", "lost", "closed", "born"]),
};
const ids = (s: string) => structuresIn(s, H).map((x) => x.id);

const POSITIVE: [string, string][] = [
  ["modal-passive", "The park will be opened by the mayor."], ["modal-passive", "The road is being repaired by the town."], ["modal-passive", "The work will be finished by the team."], 
  ["bare-quote-command", "The referee says stop."], ["bare-quote-command", "The teacher said wait."],
  ["contracted-perfect", "He's been to Japan."], ["contracted-perfect", "I've seen it."], ["contracted-perfect", "She's gone home."],
  ["have-got", "I have got a cat."], ["have-got", "Have you got a pen? I have got two."], ["have-got", "She's got a bag."], ["have-got", "I've got a pen."],
];
const NEGATIVE: string[] = [
  "He has been tired.", "She has been married for ten years.", "The shop is closed.", "He was born in May.", "I am married.", "She is lost.", "He has been to Japan.", "It has been a long day.", "We have been busy.", "No one is hurt.", "The bag is red.",
  "Rose says yes.", "The referee stops the match.", "The referee says: Stop!", "Say hello.",
  "I was in the park.", "The morning was nice.", "It was a good book.", "There is a cat.", "Is there a bank?", "There are two cats.",
  "The book is on the table.", "The house is big.", "He is tired.", "The shop is closed by six.", "Go by bus.",
  "Which bag is bigger?", "Who is that man?", "What is the book about?", "Where is the place?", "I know that Leo is ten.", "That is my bag.",
  "She wouldn't have got wet.", "If she had taken an umbrella, she would have got home dry.", "You could have got hurt.", "He might not have got the message.", "I'd have got lost.", "I like it too.", "Me too.", "We have enough money.",
  "I would like tea.", "Would you like some tea?", "I'd like a cake.", "Could you help me, please?", "Could I have some water?", "I can swim.",
  "We go in May.", "It is next to the shop.", "It is close to the bank.", "May", "May is hot.", "Leo was born in May.", "My birthday is in May.", "Leo likes swimming.", "I like swimming and reading.", "Go swimming.", "I am enjoying the film.", "He is a quick swimmer.",
  "Leo is as happy.", "She is tall.", "I am reading now.", "It is raining.", "We are going to visit Mali.", "He is going home.", "We are sitting next to the bank.",
  "I had a cat.", "I had to go.", "I had lunch.", "He's tired.", "She's at home.", "He's a doctor.", "It's big.",
  "I have a cat.", "I have been to Japan.", "She has seen it.", "Do you want tea?", "It is easy.", "It is Monday.", "It is time to go.",
  "It might rain.", "May I sit here?", "We may go.", "He must be tired.", "You must have a ticket.", "I would have a big house.", "She might have a cold.",
  "I get up at six.", "Stand up.", "Wake up.", "Look at the map.", "Turn left.", "Come back soon.",
  "My teacher asked us to write down a new word.", "Rose asked Leo to help.", "Ann told me a story.", "I would have a cat.",
];

describe("structure-not-yet detectors: every structure the validator should hold back until its week", () => {
  it("has a day and a description for each detector, one detector per id", () => {
    expect(new Set(STRUCTURE_DETECTORS.map((d) => d.id)).size).toBe(STRUCTURE_DETECTORS.length);
    for (const d of STRUCTURE_DETECTORS) { expect(d.day, d.id).toBeGreaterThanOrEqual(151); expect(d.what.length, d.id).toBeGreaterThan(10); }
    // the present passive (225), as ... as (220), the past passive (232) and who / which / that relatives (239, 240) are ERROR gates of grammar-not-yet;
    // where / whose relatives (246) and the phrasal verbs of the bank (253, 254) are ERROR gates of grammar-not-yet since weeks 36-37
    expect(STRUCTURE_DETECTORS.filter((d) => d.id === "as-as" || d.id === "relative-clause")).toEqual([]);
    expect(STRUCTURE_DETECTORS.filter((d) => d.id === "relative-where-whose" || d.id === "phrasal-verb")).toEqual([]);
    expect(ids("Rice is grown in Thailand.")).toEqual([]);
    expect(ids("The bridge was built in 1900.")).toEqual([]);
    expect(ids("The book was written by Ray.")).toEqual([]);
    expect(ids("The man who lives here is a doctor.")).toEqual([]);
    // the perfect passive (282) and reported statements (288) are ERROR gates of grammar-not-yet since weeks 41-42 (perfect-passive, reported-statements)
    expect(ids("The house has been built.")).toEqual([]);
    expect(ids("He said that he was tired.")).toEqual([]);
    expect(STRUCTURE_DETECTORS.filter((d) => d.id === "passive" || d.id === "reported-speech")).toEqual([]);
    // conditionals (190, 197), the present continuous for the future (198), would outside would like (204), could / was able to (211) and might / may (260)
    // are ERROR gates of grammar-not-yet, not warnings here
    expect(STRUCTURE_DETECTORS.filter((d) => ["conditional-if", "present-continuous-future", "would-other", "could-past-ability", "might-may-shall"].includes(d.id))).toEqual([]);
  });
  it("puts every phase-4 structure on its real day from the approved outline (docs/CURRICULUM.md 7.3), so day 271 does not unlock them all at once", () => {
    const dayOf = (id: string) => STRUCTURE_DETECTORS.find((d) => d.id === id)?.day;
    // shall / suggestions (344) and question tags (345) are ERROR gates of grammar-not-yet since weeks 49-50: no phase-4 warning detector is left
    expect(STRUCTURE_DETECTORS.filter((d) => ["shall", "question-tag"].includes(d.id))).toEqual([]);
    expect(STRUCTURE_DETECTORS.filter((d) => d.day >= PHASE_4_DAY && d.day < NEVER_DAY).map((d) => [d.id, d.day])).toEqual([]);
    // not taught as a model at all (CURRICULUM 7.6: have got is only named on a card; a bare quoted command is a style error): never allowed
    expect(dayOf("have-got")).toBe(NEVER_DAY);
    expect(dayOf("bare-quote-command")).toBe(NEVER_DAY);
    // a passive with a modal / being + by (will be opened by, is being repaired by) is not taught in phase 4 (CURRICULUM 7.6)
    expect(dayOf("modal-passive")).toBe(NEVER_DAY);
    expect(NEVER_DAY).toBeGreaterThan(365);
    // there was / will be (271), the past perfect (274), the present perfect continuous (281), the perfect passive (282), reported statements (288, 289),
    // reported questions (295) and commands (296), It is + adjective + to (310), the third conditional (316, 317), should have (323), the perfect
    // modals of deduction (330) and non-defining relatives (331) are ERROR gates of grammar-not-yet: no warning detector left before day 344
    expect(STRUCTURE_DETECTORS.filter((d) => d.day >= PHASE_4_DAY && d.day < 344).map((d) => [d.id, d.day])).toEqual([]);
    expect(STRUCTURE_DETECTORS.filter((d) => ["should-have", "perfect-modal", "non-defining-relative"].includes(d.id))).toEqual([]);
    expect(ids("You should have visited Mali.")).toEqual([]);
    expect(ids("He must have been tired.")).toEqual([]);
    expect(ids("My friend, who lives in Chiang Mai, is a nurse.")).toEqual([]);
    expect(STRUCTURE_DETECTORS.filter((d) => d.id === "it-adj-to" || d.id === "third-conditional")).toEqual([]);
    expect(ids("It is easy to learn English.")).toEqual([]);
    expect(ids("I would have gone.")).toEqual([]);
    expect(STRUCTURE_DETECTORS.filter((d) => d.id === "reported-question" || d.id === "reported-command")).toEqual([]);
    expect(ids("Leo asked if I was ready.")).toEqual([]);
    expect(ids("The doctor told me to rest.")).toEqual([]);
  });
  it.each(POSITIVE)("%s fires on: %s", (id, sentence) => expect(ids(sentence), sentence).toContain(id));
  it.each(NEGATIVE)("is quiet on: %s", (sentence) => expect(ids(sentence), sentence).toEqual([]));
});
