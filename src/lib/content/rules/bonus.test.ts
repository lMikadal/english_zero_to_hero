// @vitest-environment node
// Bonus word decks (content/vocab/oxford-3000-bonus/): docs/CONTENT_SCHEMA.md "ชุดคำเสริม".
import { describe, expect, it } from "vitest";
import type { Exercise, VocabItem } from "../schema";
import { buildContext } from "./context";
import { BONUS_EXAMPLES_RULE, BONUS_WORDS_RULE, checkBonusExamples, checkBonusWords } from "./bonus";
import { checkGlossUniqueness, GLOSS_RULE } from "./gloss";
import { checkContentRules } from "./index";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem, type WordSpec } from "./test-support";
import { summarize } from "../validate";
import { BONUS_UNLOCK_AFTER_DAY } from "@/lib/bonus/config";

const bonusFile = (level: string) => `content/vocab/oxford-3000-bonus/${level}.json`;
const at = (level: VocabItem["oxford"]["level"], spec: WordSpec): VocabItem => ({ ...vocabItem(spec), oxford: { list: "3000", level } });

// a tiny course: day 1 teaches "I", "like", "my", "cat"; day 2 teaches "dog"
const taught = [vocabItem({ id: "v-i", word: "I" }), vocabItem({ id: "v-like", word: "like", pos: "verb" }), vocabItem({ id: "v-my", word: "my" }), vocabItem({ id: "v-cat", word: "cat" }), vocabItem({ id: "v-dog", word: "dog" })];
const course = [lessonFile(1, ["v-i", "v-like", "v-my", "v-cat"], []), lessonFile(2, ["v-dog"], [])];

function ctxWith(bonus: Record<string, VocabItem[]>, lessons = course, extraBank: VocabItem[] = []) {
  return buildContext(data(lessons, [vocabFile([...taught, ...extraBank]), ...Object.entries(bonus).map(([lv, items]) => vocabFile(items, bonusFile(lv)))]));
}

describe("bonus-words (structure)", () => {
  it("accepts a well-formed deck", () => {
    const ctx = ctxWith({ a1: [at("A1", { id: "v-bicycle", word: "bicycle", examples: ["I like my cat."] })] });
    expect(checkBonusWords(ctx)).toEqual([]);
  });

  it("the level must match the file name, the list must be 3000, and the file must be a1/a2/b1/b2.json", () => {
    const ctx = ctxWith({
      a1: [at("A2", { id: "v-among", word: "among" })],
      b2: [{ ...at("B2", { id: "v-abandon", word: "abandon" }), oxford: { list: "5000", level: "B2" } }],
      c1: [at("A1", { id: "v-afraid", word: "afraid" })],
    });
    const msgs = checkBonusWords(ctx).map((p) => `${p.file} ${p.id} ${p.message}`);
    expect(msgs.some((m) => m.includes("v-among") && m.includes("A2") && m.includes("a1.json"))).toBe(true);
    expect(msgs.some((m) => m.includes("v-abandon") && m.includes("5000"))).toBe(true);
    expect(msgs.some((m) => m.includes("c1.json") && m.includes("a1, a2, b1, b2"))).toBe(true);
    expect(checkBonusWords(ctx).every((p) => p.rule === BONUS_WORDS_RULE && p.severity === undefined)).toBe(true);
  });

  it("headword + part of speech is unique across the bank and the decks (case-insensitive); another pos of a taught headword is allowed", () => {
    const ctx = ctxWith({
      a1: [
        at("A1", { id: "v-cat-verb", word: "cat", pos: "verb" }), // the bank teaches cat (noun): allowed
        at("A1", { id: "v-dog-noun", word: "Dog", pos: "noun" }), // the bank teaches dog (noun): same headword + pos
        at("A1", { id: "v-bicycle", word: "bicycle" }),
      ],
      a2: [
        at("A2", { id: "v-bicycle-verb", word: "Bicycle", pos: "verb" }), // another pos of a deck word: allowed
        at("A2", { id: "v-bicycle-noun", word: "BICYCLE", pos: "Noun" }), // same headword + pos as a deck word
      ],
    });
    const out = checkBonusWords(ctx);
    expect(out.map((p) => p.id).sort()).toEqual(["v-bicycle-noun", "v-dog-noun"]);
    expect(out.find((p) => p.id === "v-dog-noun")!.message).toContain("v-dog");
    expect(out.find((p) => p.id === "v-bicycle-noun")!.message).toContain("v-bicycle");
  });

  it("a bonus entry whose headword the bank already has must use the id v-<word>-<pos>", () => {
    const point = vocabItem({ id: "v-point-noun", word: "point", pos: "noun" });
    const ok = checkBonusWords(ctxWith({ b1: [at("B1", { id: "v-point-verb", word: "point", pos: "verb" })] }, course, [point]));
    expect(ok).toEqual([]);
    const out = checkBonusWords(ctxWith({ b1: [at("B1", { id: "v-point", word: "point", pos: "verb" })] }, course, [point]));
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("v-point-verb");
    expect(out[0].message).toContain("v-point-noun");
    // a modal verb or an article gets a hyphen, as in the bank (v-may-modal-verb)
    const may = vocabItem({ id: "v-may", word: "may", pos: "noun" });
    expect(checkBonusWords(ctxWith({ a2: [at("A2", { id: "v-may-modal-verb", word: "may", pos: "modal verb" })] }, course, [may]))).toEqual([]);
  });

  it("the gloss of a same-headword bonus entry must differ from the taught entry's gloss (gloss-unique)", () => {
    const ctx = ctxWith({ a1: [at("A1", { id: "v-cat-verb", word: "cat", pos: "verb", th: "คำv-cat" })] });
    const out = checkGlossUniqueness(ctx);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: GLOSS_RULE, id: "v-cat-verb" });
    expect(out[0].message).toContain("v-cat");
  });

  it("a lesson must not teach a bonus word nor use its id in an exercise", () => {
    const match: Exercise = { id: exId(2, "vocab"), type: "vocab_match", instruction, pairs: [{ vocabId: "v-bicycle" }, { vocabId: "v-dog" }] } as Exercise;
    const lessons = [lessonFile(1, ["v-i", "v-like", "v-my", "v-cat", "v-bicycle"], []), lessonFile(2, ["v-dog"], [match])];
    const out = checkBonusWords(ctxWith({ a1: [at("A1", { id: "v-bicycle", word: "bicycle" })] }, lessons));
    expect(out.map((p) => p.file)).toEqual(["content/lessons/day-001.json", "content/lessons/day-002.json"]);
    expect(out.every((p) => p.message.includes("v-bicycle"))).toBe(true);
  });
});

describe("bonus-words: forms of bank words", () => {
  it("a bonus headword must not be a listed form of a bank word, nor a bonus form a bank headword (case-insensitive, / lists split)", () => {
    const bank = [vocabItem({ id: "v-mouse", word: "mouse", forms: { plural: "mice / Mouses" } })];
    const ctx = ctxWith({
      a1: [at("A1", { id: "v-mice", word: "Mice" }), at("A1", { id: "v-dogs-verb", word: "dogs", pos: "verb" })],
      a2: [at("A2", { id: "v-hound", word: "hound", pos: "verb", forms: { past: "houNDed", other: "CAT" } })],
    }, course, bank);
    const out = checkBonusWords(ctx);
    expect(out.map((p) => p.id).sort()).toEqual(["v-hound", "v-mice"]);
    expect(out.find((p) => p.id === "v-mice")!.message).toContain("v-mouse");
    expect(out.find((p) => p.id === "v-hound")!.message).toContain("v-cat");
  });
});

describe("bonus-words: a form equal to its own headword", () => {
  it("run (pastParticiple run) does not make a bonus run noun a 'form of a bank word'", () => {
    const run = vocabItem({ id: "v-run", word: "run", pos: "verb", forms: { past: "ran", pastParticiple: "run" } });
    expect(checkBonusWords(ctxWith({ b1: [at("B1", { id: "v-run-noun", word: "run", pos: "noun" })] }, course, [run]))).toEqual([]);
  });
});

describe("bonus-examples (readability)", () => {
  // day 61 teaches "zebra", day 151 teaches "lion": after the A1 unlock day, after the A2 unlock day
  const later = [...course, lessonFile(BONUS_UNLOCK_AFTER_DAY.A1 + 1, ["v-zebra"], []), lessonFile(BONUS_UNLOCK_AFTER_DAY.A2 + 1, ["v-lion"], [])];
  const laterBank = [vocabItem({ id: "v-zebra", word: "zebra" }), vocabItem({ id: "v-lion", word: "lion" })];
  it("each deck is read as of its own unlock day (BONUS_UNLOCK_AFTER_DAY): a word taught after it is not allowed", () => {
    const ctx = ctxWith({
      a1: [at("A1", { id: "v-bicycle", word: "bicycle", examples: ["My zebra."] })],
      a2: [at("A2", { id: "v-among", word: "among", examples: ["My zebra.", "My lion."] })],
      b1: [at("B1", { id: "v-border", word: "border", examples: ["My lion and my zebra."] })],
    }, later, laterBank);
    const out = checkBonusExamples(ctx);
    expect(out.map((p) => `${p.id} ${p.message.match(/"(zebra|lion)"/g)?.join(",")}`)).toEqual(['v-bicycle "zebra"', 'v-among "lion"']);
    expect(out[0].message).toContain(`day ${BONUS_UNLOCK_AFTER_DAY.A1}`);
  });

  it("allows every word taught in the course (any day), the headword and its forms", () => {
    const ctx = ctxWith({ a1: [at("A1", { id: "v-bicycle", word: "bicycle", forms: { plural: "bicycles" }, examples: ["I like my dog.", "My bicycles."] })] });
    expect(checkBonusExamples(ctx)).toEqual([]);
  });

  it("allows other bonus words of the same or a lower deck, but not of a higher deck", () => {
    const ctx = ctxWith({
      a1: [at("A1", { id: "v-bicycle", word: "bicycle", examples: ["My bicycle."] })],
      a2: [at("A2", { id: "v-among", word: "among", examples: ["My bicycle among my cat."] }), at("A2", { id: "v-average", word: "average", examples: ["Among my average cat."] })],
      b1: [at("B1", { id: "v-border", word: "border", examples: ["My border."] })],
    });
    expect(checkBonusExamples(ctx)).toEqual([]);
    const ctx2 = ctxWith({
      a1: [at("A1", { id: "v-bicycle", word: "bicycle", examples: ["My bicycle among my border."] })],
      a2: [at("A2", { id: "v-among", word: "among", examples: ["Among my cat."] })],
      b1: [at("B1", { id: "v-border", word: "border", examples: ["My border."] })],
    });
    const out = checkBonusExamples(ctx2);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: BONUS_EXAMPLES_RULE, id: "v-bicycle", file: bonusFile("a1") });
    expect(out[0].message).toContain('"among"');
    expect(out[0].message).toContain('"border"');
  });

  it("flags a word that is neither taught nor a bonus word", () => {
    const out = checkBonusExamples(ctxWith({ b2: [at("B2", { id: "v-abandon", word: "abandon", examples: ["I abandon my zebra."] })] }));
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain('"zebra"');
    expect(out[0].message).not.toContain('"abandon"');
  });
});

describe("bonus-examples: no prices (docs/CAST.md: no real prices; found 5 times in the A2 deck's review)", () => {
  const prices = (examples: string[]) => checkBonusExamples(ctxWith({ a1: [at("A1", { id: "v-bicycle", word: "bicycle", examples })] })).filter((p) => p.message.includes("price"));
  it("flags an amount of money in digits or words, with a currency word or a symbol", () => {
    for (const en of ["My bicycle costs 900 baht.", "My bicycle costs 1,000 baht a night.", "My bicycle costs ninety pence.", "My bicycle costs two hundred dollars.", "My bicycle costs $20.", "My bicycle costs £5.", "My bicycle costs 5 euros.", "My bicycle costs 900 THB.", "My bicycle costs baht 900.", "My bicycle costs a dollar.", "My bicycle costs 50p."]) {
      expect(prices([en]).length, en).toBe(1);
    }
    expect(prices(["My bicycle costs 900 baht."])[0].message).toContain("examples[0]");
  });
  it("does not flag money words without an amount, nor other numbers", () => {
    expect(prices(["I like my dollars.", "I found a penny in my bag.", "I don't have a cent.", "I like my 3 dogs.", "I like ninety dogs."])).toEqual([]);
  });
});

describe("bonus-examples: the entry's own headword in the tokens the sentence is cut into", () => {
  it("cannot (cut into can + not) passes in its own sentences; can alone still fails elsewhere", () => {
    const ctx = ctxWith({ a1: [at("A1", { id: "v-cannot", word: "cannot", pos: "modal verb", examples: ["I cannot like my dog."] }), at("A1", { id: "v-bicycle", word: "bicycle", examples: ["I can like my bicycle."] })] });
    const out = checkBonusExamples(ctx);
    expect(out.map((p) => p.id)).toEqual(["v-bicycle"]);
    expect(out[0].message).toContain('"can"');
  });
  it("hyphenated, multi-word and apostrophe headwords: T-shirt, next to, no one, o'clock", () => {
    const ctx = ctxWith({ a1: [
      at("A1", { id: "v-t-shirt", word: "T-shirt", forms: { plural: "T-shirts" }, examples: ["My T-shirt.", "My T-shirts."] }),
      at("A1", { id: "v-next-to", word: "next to", pos: "preposition", examples: ["My cat is next to my dog."] }),
      at("A1", { id: "v-no-one", word: "no one", pos: "pronoun", examples: ["No one likes my cat."] }),
      at("A1", { id: "v-o-clock", word: "o'clock", pos: "adverb", examples: ["My cat, o'clock."] }),
      at("A1", { id: "v-bicycle", word: "bicycle", examples: ["My shirt."] }),
    ] }, [lessonFile(1, ["v-i", "v-like", "v-my", "v-cat"], []), lessonFile(2, ["v-dog", "v-is"], [])], [vocabItem({ id: "v-is", word: "is" })]);
    const out = checkBonusExamples(ctx);
    expect(out.map((p) => `${p.id} ${p.message.match(/: (.*)\. Rewrite/)?.[1]}`)).toEqual(['v-bicycle "shirt"']);
  });
});

describe("bank rules that also apply to bonus words", () => {
  it("gloss-unique: a bonus gloss must not repeat a taught word's gloss item (the Thai->English card)", () => {
    const ctx = ctxWith({ a1: [at("A1", { id: "v-bicycle", word: "bicycle", th: "แมว" })] });
    ctx.bank.get("v-cat")!.item.th = "แมว";
    const out = checkGlossUniqueness(ctx).filter((p) => p.severity !== "warning");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: GLOSS_RULE, id: "v-bicycle" });
  });
  it("gloss-unique: two bonus words must not share a gloss item either", () => {
    const ctx = ctxWith({ a1: [at("A1", { id: "v-bicycle", word: "bicycle", th: "จักรยาน" })], a2: [at("A2", { id: "v-among", word: "among", th: "จักรยาน" })] });
    expect(checkGlossUniqueness(ctx).filter((p) => p.severity !== "warning").map((p) => p.id)).toEqual(["v-among"]);
  });
  it("gloss-no-headword applies to bonus entries (the bank rules check the decks on their own: checkContentRules)", () => {
    const d = data(course, [vocabFile(taught), vocabFile([at("A1", { id: "v-bicycle", word: "bicycle", th: "จักรยาน (bicycle)" })], bonusFile("a1"))]);
    expect(checkContentRules(d).filter((p) => p.rule === "gloss-no-headword").map((p) => p.id)).toContain("v-bicycle");
  });
});

describe("gloss-unique for bonus entries: a true synonym may share the main text when its bracket tells the two apart", () => {
  const father = vocabItem({ id: "v-father", word: "father", th: "พ่อ" });
  const lessons = [lessonFile(1, ["v-i", "v-like", "v-my", "v-cat", "v-father"], []), lessonFile(2, ["v-dog"], [])];
  const gloss = (bonus: Record<string, VocabItem[]>, bank: VocabItem[] = [father]) => checkGlossUniqueness(ctxWith(bonus, lessons, bank));
  it("dad \"พ่อ (คำเรียกแบบเป็นกันเอง)\" next to the taught father \"พ่อ\": no error, no warning", () => {
    expect(gloss({ a1: [at("A1", { id: "v-dad", word: "dad", th: "พ่อ (คำเรียกแบบเป็นกันเอง)" })] })).toEqual([]);
  });
  it("an empty bracket tells nothing apart: \"พ่อ ()\" next to father \"พ่อ\" is an error", () => {
    expect(gloss({ a1: [at("A1", { id: "v-dad", word: "dad", th: "พ่อ ()" })] }).map((p) => [p.id, p.severity ?? "error"])).toEqual([["v-dad", "error"]]);
    expect(gloss({ a1: [at("A1", { id: "v-dad", word: "dad", th: "พ่อ ( )" })] }).map((p) => p.id)).toEqual(["v-dad"]);
  });
  it("also when the taught gloss has its own bracket, and between two bonus words", () => {
    const film = vocabItem({ id: "v-father", word: "film", th: "หนัง (ภาพยนตร์)" });
    expect(gloss({ a1: [at("A1", { id: "v-movie", word: "movie", th: "หนัง (คำแบบอเมริกัน)" })] }, [film])).toEqual([]);
    const everyone = vocabItem({ id: "v-father", word: "everyone", th: "ทุกคน" }); // taught (day 1)
    expect(gloss({ a1: [at("A1", { id: "v-everybody", word: "everybody", th: "ทุกคน (ลงท้าย -body)" })] }, [everyone])).toEqual([]);
    expect(gloss({ a1: [at("A1", { id: "v-folks", word: "folks", th: "ทุกคน (ภาษาพูด)" }), at("A1", { id: "v-everybody", word: "everybody", th: "ทุกคน (ลงท้าย -body)" })] }, [everyone])).toEqual([]);
  });
  it("still an error: the identical full gloss item, or a shared main text without a bracket on the bonus side", () => {
    const same = gloss({ a1: [at("A1", { id: "v-dad", word: "dad", th: "พ่อ" })] });
    expect(same.map((p) => [p.id, p.severity])).toEqual([["v-dad", undefined]]);
    const sameBracket = gloss({ a1: [at("A1", { id: "v-dad", word: "dad", th: "พ่อ (ผู้ชาย)" })] }, [vocabItem({ id: "v-father", word: "father", th: "พ่อ (ผู้ชาย)" })]);
    expect(sameBracket.map((p) => [p.id, p.severity])).toEqual([["v-dad", undefined]]);
    const bare = gloss({ a1: [at("A1", { id: "v-dad", word: "dad", th: "พ่อ" })] }, [vocabItem({ id: "v-father", word: "father", th: "พ่อ (ผู้ให้กำเนิด)" })]);
    expect(bare.map((p) => [p.id, p.severity])).toEqual([["v-dad", undefined]]);
    expect(bare[0].message).toContain("bracket");
    // an earlier bonus entry without a bracket is the bonus side too
    const first = gloss({ a1: [at("A1", { id: "v-movie", word: "movie", th: "หนัง" }), at("A1", { id: "v-film2", word: "flick", th: "หนัง (ภาษาพูด)" })] }, []);
    expect(first.map((p) => [p.id, p.severity])).toEqual([["v-movie", undefined]]);
  });
  it("course entries keep today's behaviour: a near-clash between two taught words is a warning", () => {
    const dog = vocabItem({ id: "v-dog", word: "dog", th: "พ่อ (ผู้ให้กำเนิด)" }); // taught on day 2, after father (day 1)
    const both = checkGlossUniqueness(buildContext(data(lessons, [vocabFile([...taught.filter((t) => t.id !== "v-dog"), dog, father])])));
    expect(both.map((p) => [p.id, p.severity])).toEqual([["v-dog", "warning"]]);
  });
});

describe("the decks never change the course bank (buildContext)", () => {
  it("ctx.bank holds the course entries only; the bonus entries are in ctx.bonus", () => {
    const ctx = ctxWith({ a1: [at("A1", { id: "v-the", word: "the", pos: "definite article" }), at("A1", { id: "v-next-to", word: "next to", pos: "preposition" })] });
    expect([...ctx.bank.keys()].sort()).toEqual(taught.map((t) => t.id).sort());
    expect([...ctx.bonus.keys()]).toEqual(["v-the", "v-next-to"]);
  });
});

describe("summary", () => {
  it("bonus words are not counted as 'not yet in any lesson' (they are exempt); they are counted on their own", () => {
    const d = data(course, [vocabFile(taught), vocabFile([at("A1", { id: "v-bicycle", word: "bicycle" })], bonusFile("a1"))]);
    expect(summarize(d)).toEqual({ lessons: 2, words: 5, introduced: 5, notIntroduced: 0, bonus: 1, aboveLevel: {} });
  });
});
