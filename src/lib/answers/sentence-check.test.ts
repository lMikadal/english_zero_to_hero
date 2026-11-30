import { describe, expect, it } from "vitest";
import { checkSentence, MAX_SENTENCE_CHARS, MIN_SENTENCE_WORDS, sentenceForms } from "./sentence-check";

const visit = { word: "visit", pos: "verb", forms: { past: "visited", pastParticiple: "visited" } };
const favourite = { word: "favourite", pos: "adjective", forms: { gradable: "no", usSpelling: "favorite" } };
const delicious = { word: "delicious", pos: "adjective", forms: { comparative: "more delicious", superlative: "most delicious" } };
const go = { word: "go", pos: "verb", forms: { past: "went", pastParticiple: "gone" } };
const be = { word: "be", pos: "verb", forms: { present: "am / is / are", past: "was / were", pastParticiple: "been" } };
const eleven = { word: "eleven", pos: "number" };

describe("sentenceForms (what counts as \"a form of the word\")", () => {
  it("the headword, the forms the bank lists and the regular -s / -ing / -ed of lexicon.ts", () => {
    expect([...sentenceForms(visit)].filter((f) => !/tt/.test(f)).sort()).toEqual(["visit", "visited", "visiting", "visits"]);
    expect([...sentenceForms(go)].sort()).toEqual(["goes", "going", "gone", "went", "go"].sort());
    expect([...sentenceForms(be)].sort()).toEqual(["am", "are", "be", "been", "being", "is", "was", "were"]);
  });
  it("a marker in the bank's forms is not a form (`gradable: no`), the other spelling is", () => {
    expect([...sentenceForms(favourite)].sort()).toEqual(["favorite", "favourite"]);
  });
  it("the helper word of a two-word form is NOT a form: \"more delicious\" does not make \"more\" count", () => {
    expect([...sentenceForms(delicious)]).toEqual(["delicious"]);
  });
  it("a two-word entry counts by its head word (ice cream -> cream; wake up -> wake / woke), never by the particle", () => {
    expect([...sentenceForms({ word: "wake up", pos: "verb", forms: { past: "woke up" } })].sort()).toEqual(["wake", "wakes", "waking", "woke"]);
    expect(sentenceForms({ word: "ice cream", pos: "noun" }).has("ice")).toBe(false);
  });
});

describe("checkSentence (use_in_sentence: the checks that need no AI)", () => {
  it("ok: a sentence of three words or more that holds the word", () => {
    expect(checkSentence("I visit my grandmother every Sunday.", visit)).toEqual({ words: 6, hasWord: true, enoughWords: true, tooLong: false, ok: true });
    expect(MIN_SENTENCE_WORDS).toBe(3);
  });
  it("any form counts, in any case, next to punctuation", () => {
    for (const s of ["I have visited Chiang Mai twice.", "She visits us.", "Visiting friends is fun!", "We VISITED, then ate.", "(I visit) them: often"]) expect(checkSentence(s, visit).hasWord, s).toBe(true);
    for (const s of ["I went home early.", "She has gone out.", "He goes to work.", "We are going now."]) expect(checkSentence(s, go).hasWord, s).toBe(true);
  });
  it("the word inside another word does not count", () => {
    expect(checkSentence("The visitors are here now.", visit).hasWord).toBe(false);
    expect(checkSentence("I have forgone it.", go).hasWord).toBe(false);
  });
  it("a digit never stands for a number word (no digit folding here)", () => {
    expect(checkSentence("I have 11 cats.", eleven).hasWord).toBe(false);
    expect(checkSentence("I have eleven cats.", eleven).hasWord).toBe(true);
  });
  // Review of PR #92 (S3): a negative is unambiguous (unlike 's and 'd), and "I can't swim." is the natural sentence for "can".
  it("a n't negative and \"cannot\" hold their auxiliary or modal: can't / cannot -> can, won't -> will, don't -> do", () => {
    const modal = (word: string) => ({ word, pos: "modal verb" });
    const doAux = { word: "do", pos: "auxiliary verb", forms: { past: "did", pastParticiple: "done" } };
    const have = { word: "have", pos: "verb", forms: { past: "had", pastParticiple: "had", thirdPerson: "has" } };
    for (const s of ["I can't swim well.", "I cannot swim well.", "I can’t swim well.", "CAN'T you swim?"]) expect(checkSentence(s, modal("can")).hasWord, s).toBe(true);
    for (const s of ["She won't go.", "She won’t go there."]) expect(checkSentence(s, modal("will")).hasWord, s).toBe(true);
    expect(checkSentence("You mustn't run in the library.", modal("must")).hasWord).toBe(true);
    expect(checkSentence("You shouldn't eat that.", modal("should")).hasWord).toBe(true);
    expect(checkSentence("I couldn't sleep well.", modal("could")).hasWord).toBe(true);
    expect(checkSentence("He wouldn't help us.", modal("would")).hasWord).toBe(true);
    for (const s of ["I don't like fish.", "She doesn't like fish.", "We didn't go out.", "We didn’t go out."]) expect(checkSentence(s, doAux).hasWord, s).toBe(true);
    for (const s of ["I haven't seen it.", "She hasn't seen it.", "They hadn't seen it."]) expect(checkSentence(s, have).hasWord, s).toBe(true);
    // be: only because the bank entry lists is / are / was / were as its forms
    for (const s of ["It isn't far away.", "They aren't at home.", "He wasn't at school.", "We weren't at home."]) expect(checkSentence(s, be).hasWord, s).toBe(true);
    expect(checkSentence("It isn't far away.", { word: "be", pos: "verb" }).hasWord).toBe(false);
  });
  it("a negative holds ONLY its own auxiliary: can't is not will, won't is not want, don't is not have", () => {
    expect(checkSentence("I can't swim well.", { word: "will", pos: "modal verb" }).hasWord).toBe(false);
    expect(checkSentence("She won't go there.", { word: "want", pos: "verb" }).hasWord).toBe(false);
    expect(checkSentence("She won't go there.", { word: "win", pos: "verb", forms: { past: "won", pastParticiple: "won" } }).hasWord).toBe(false);
    expect(checkSentence("I don't like fish.", { word: "have", pos: "verb", forms: { past: "had", thirdPerson: "has" } }).hasWord).toBe(false);
    expect(checkSentence("I can't swim well.", { word: "not", pos: "adverb" }).hasWord).toBe(false);
  });
  it("'s and 'd stay folded away: they are ambiguous (he's = he is / he has, I'd = I would / I had)", () => {
    expect(checkSentence("He's been here before.", { word: "have", pos: "verb", forms: { past: "had", thirdPerson: "has" } }).hasWord).toBe(false);
    expect(checkSentence("He's happy today.", be).hasWord).toBe(false);
    expect(checkSentence("I'd like some tea.", { word: "would", pos: "modal verb" }).hasWord).toBe(false);
    expect(checkSentence("I'd seen it before.", { word: "have", pos: "verb", forms: { past: "had", thirdPerson: "has" } }).hasWord).toBe(false);
  });
  it("a contraction is not unfolded: I'm does not hold a form of be, I've does not hold have", () => {
    expect(checkSentence("I'm happy today.", be).hasWord).toBe(false);
    expect(checkSentence("They're my friends now.", be).hasWord).toBe(false);
    expect(checkSentence("I am happy today.", be).hasWord).toBe(true);
    expect(checkSentence("I've got a cat.", { word: "have", pos: "verb", forms: { past: "had", thirdPerson: "has" } }).hasWord).toBe(false);
  });
  it("only a possessive / clitic 's on the word itself is looked through (my friend's house)", () => {
    const friend = { word: "friend", pos: "noun", forms: { plural: "friends" } };
    expect(checkSentence("My friend's house is big.", friend).hasWord).toBe(true);
    expect(checkSentence("My friend’s house is big.", friend).hasWord).toBe(true); // typographic apostrophe
  });
  it("the helper word of a comparative does not count for the adjective", () => {
    expect(checkSentence("I want more rice please.", delicious).hasWord).toBe(false);
    expect(checkSentence("This soup is more delicious.", delicious).hasWord).toBe(true);
    expect(checkSentence("There is no cake left.", favourite).hasWord).toBe(false);
  });
  it("a two-word entry needs BOTH words: the head word in any form, the other word as written (get up is not satisfied by get)", () => {
    const getUp = { word: "get up", pos: "verb", forms: { past: "got up", pastParticiple: "got up" } };
    const postOffice = { word: "post office", pos: "noun", forms: { plural: "post offices" } };
    expect(checkSentence("I get a book today.", getUp).hasWord).toBe(false);
    expect(checkSentence("Look up at me.", getUp).hasWord).toBe(false);
    expect(checkSentence("I got up at six.", getUp).hasWord).toBe(true);
    expect(checkSentence("She gets up early.", getUp).hasWord).toBe(true);
    expect(checkSentence("Get him up now.", getUp).hasWord).toBe(true); // the two words may be apart
    expect(checkSentence("My office is big.", postOffice).hasWord).toBe(false);
    expect(checkSentence("The post offices are closed.", postOffice).hasWord).toBe(true);
  });
  it("a headword with an apostrophe is matched as written (o'clock)", () => {
    const oclock = { word: "o'clock", pos: "adverb" };
    expect(checkSentence("It is nine o'clock.", oclock).hasWord).toBe(true);
    expect(checkSentence("It is nine o’clock.", oclock).hasWord).toBe(true);
    expect(checkSentence("The clock is old.", oclock).hasWord).toBe(false);
  });
  it("a verb written with its last consonant doubled counts (winning, planned): the lexicon lists few of these, and a learner who wrote the word must not be stopped", () => {
    const win = { word: "win", pos: "verb", forms: { past: "won", pastParticiple: "won" } };
    expect(checkSentence("We are winning the match.", win).hasWord).toBe(true);
    expect(checkSentence("I travelled to Chiang Mai.", { word: "travel", pos: "verb" }).hasWord).toBe(true);
    expect(checkSentence("She hopped on one leg.", { word: "hop", pos: "verb" }).hasWord).toBe(true);
    // only verbs, only one vowel + one consonant at the end (never w, x, y)
    expect(sentenceForms({ word: "visit", pos: "verb" }).has("visitting")).toBe(true);
    expect(sentenceForms({ word: "play", pos: "verb" }).has("playying")).toBe(false);
    expect(sentenceForms({ word: "read", pos: "verb" }).has("readding")).toBe(false);
    expect(sentenceForms({ word: "win", pos: "noun" }).has("winning")).toBe(false);
  });
  // Review of PR #92 (S1): the app takes US spellings elsewhere (spell_word), so a US-spelled plural or past is the word too.
  it("the other spelling of the bank entry inflects like the headword: colors, centers, neighbors, theaters, kilometers, grayer", () => {
    const colour = { word: "colour", pos: "noun", forms: { plural: "colours", usSpelling: "color" } };
    const centre = { word: "centre", pos: "noun", forms: { usSpelling: "center" } };
    const neighbour = { word: "neighbour", pos: "noun", forms: { usSpelling: "neighbor" } };
    const theatre = { word: "theatre", pos: "noun", forms: { plural: "theatres", usSpelling: "theater" } };
    const kilometre = { word: "kilometre", pos: "noun", forms: { plural: "kilometres", usSpelling: "kilometer" } };
    const grey = { word: "grey", pos: "adjective", forms: { comparative: "greyer", superlative: "greyest", usSpelling: "gray" } };
    const mom = { word: "mom", pos: "noun", forms: { ukSpelling: "mum" } };
    expect(checkSentence("I like the colors here.", colour).hasWord).toBe(true);
    expect(checkSentence("The city has two centers.", centre).hasWord).toBe(true);
    expect(checkSentence("My neighbors are kind.", neighbour).hasWord).toBe(true);
    expect(checkSentence("There are two theaters here.", theatre).hasWord).toBe(true);
    expect(checkSentence("We walked five kilometers today.", kilometre).hasWord).toBe(true);
    expect(checkSentence("The sky is grayer today.", grey).hasWord).toBe(true);
    expect(checkSentence("The moms are here now.", mom).hasWord).toBe(true);
    expect(checkSentence("Their mums are here now.", mom).hasWord).toBe(true);
    // nothing but the entry's own inflections, respelled
    expect([...sentenceForms(colour)].sort()).toEqual(["color", "colors", "colour", "colours"]);
    expect([...sentenceForms(grey)].sort()).toEqual(["gray", "grayer", "grayest", "grey", "greyer", "greyest"]);
    expect([...sentenceForms(favourite)].sort()).toEqual(["favorite", "favourite"]);
    expect(checkSentence("I colored the picture.", colour).hasWord).toBe(false); // a noun gets no -ed
  });
  it("a verb whose listed past doubles a final l the UK way also counts undoubled, the US way: traveled, traveling, canceled", () => {
    const travel = { word: "travel", pos: "verb", forms: { past: "travelled", pastParticiple: "travelled" } };
    const cancel = { word: "cancel", pos: "verb", forms: { past: "cancelled", pastParticiple: "cancelled" } };
    expect(checkSentence("I traveled to Japan.", travel).hasWord).toBe(true);
    expect(checkSentence("We are traveling to Japan.", travel).hasWord).toBe(true);
    expect(checkSentence("They canceled the flight.", cancel).hasWord).toBe(true);
    expect(checkSentence("She is canceling it now.", cancel).hasWord).toBe(true);
    expect(checkSentence("I travelled to Japan.", travel).hasWord).toBe(true);
  });
  it("the undoubled form is NOT added where it is another word or no US spelling: hop is not hoped / hoping, plan is not planed, stop is not stoped", () => {
    const hop = { word: "hop", pos: "verb", forms: { past: "hopped", pastParticiple: "hopped" } };
    const plan = { word: "plan", pos: "verb", forms: { past: "planned", pastParticiple: "planned" } };
    const stop = { word: "stop", pos: "verb", forms: { past: "stopped", pastParticiple: "stopped" } };
    const star = { word: "star", pos: "verb", forms: { past: "starred", pastParticiple: "starred" } };
    expect(checkSentence("I hoped for rain.", hop).hasWord).toBe(false);
    expect(checkSentence("I am hoping for rain.", hop).hasWord).toBe(false);
    expect(checkSentence("He planed the wood.", plan).hasWord).toBe(false);
    expect(sentenceForms(stop).has("stoped")).toBe(false);
    expect(checkSentence("He stared at me.", star).hasWord).toBe(false);
    expect(checkSentence("We are staring at it.", star).hasWord).toBe(false);
    // one-syllable verbs in -l double in both spellings: no "feled"-like form either
    expect(sentenceForms({ word: "fill", pos: "verb" }).has("filed")).toBe(false);
  });
  it("KNOWN LIMIT (no AI): the same spelling with another meaning counts: the noun \"can\" is satisfied by the modal, \"leave\" by the direction \"left\"", () => {
    expect(checkSentence("I can swim well.", { word: "can", pos: "noun", forms: { plural: "cans" } }).hasWord).toBe(true);
    expect(checkSentence("Turn left at the bank.", { word: "leave", pos: "verb", forms: { past: "left", pastParticiple: "left" } }).hasWord).toBe(true);
  });
  it("empty, the word alone, or two words: not enough; words are counted as in free_write", () => {
    expect(checkSentence("", visit)).toMatchObject({ words: 0, hasWord: false, ok: false });
    expect(checkSentence("   ", visit)).toMatchObject({ words: 0, ok: false });
    expect(checkSentence("visit", visit)).toMatchObject({ hasWord: true, enoughWords: false, ok: false });
    expect(checkSentence("I visit.", visit)).toMatchObject({ words: 2, ok: false });
    expect(checkSentence("visit . . !", visit)).toMatchObject({ words: 1, ok: false }); // punctuation is not a word
  });
  it("three words without the word: not ok", () => {
    expect(checkSentence("I like tea.", visit)).toMatchObject({ hasWord: false, enoughWords: true, ok: false });
  });
  it(`longer than ${MAX_SENTENCE_CHARS} characters is not ok (the server stores at most that)`, () => {
    const long = `I visit ${"very ".repeat(120)}often.`;
    expect(long.length).toBeGreaterThan(MAX_SENTENCE_CHARS);
    expect(checkSentence(long, visit)).toMatchObject({ hasWord: true, enoughWords: true, tooLong: true, ok: false });
    expect(MAX_SENTENCE_CHARS).toBe(500);
  });
});
