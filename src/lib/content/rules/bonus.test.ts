// @vitest-environment node
// Bonus word decks (content/vocab/oxford-3000-bonus/): docs/CONTENT_SCHEMA.md "ชุดคำเสริม".
import { describe, expect, it } from "vitest";
import type { Exercise, VocabItem } from "../schema";
import { buildContext } from "./context";
import { BONUS_EXAMPLES_RULE, BONUS_WORDS_RULE, checkBonusExamples, checkBonusWords } from "./bonus";
import { checkGlossUniqueness, GLOSS_RULE } from "./gloss";
import { checkGlossHeadword } from "./gloss-headword";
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

  it("a bonus headword must not be a headword already in the bank (any pos), nor appear twice among the decks", () => {
    const ctx = ctxWith({
      a1: [at("A1", { id: "v-cat-verb", word: "cat", pos: "verb" }), at("A1", { id: "v-bicycle", word: "bicycle" })],
      a2: [at("A2", { id: "v-bicycle-verb", word: "Bicycle", pos: "verb" })],
    });
    const out = checkBonusWords(ctx);
    expect(out.map((p) => p.id).sort()).toEqual(["v-bicycle-verb", "v-cat-verb"]);
    expect(out.find((p) => p.id === "v-cat-verb")!.message).toContain("v-cat");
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

describe("bank rules that also apply to bonus words", () => {
  it("gloss-unique: a bonus gloss must not repeat a taught word's gloss item (the Thai->English card)", () => {
    const ctx = ctxWith({ a1: [at("A1", { id: "v-bicycle", word: "bicycle", th: "แมว" })] });
    const lessonsCat = { ...ctx };
    lessonsCat.bank.get("v-cat")!.item.th = "แมว";
    const out = checkGlossUniqueness(lessonsCat).filter((p) => p.severity !== "warning");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: GLOSS_RULE, id: "v-bicycle" });
  });
  it("gloss-unique: two bonus words must not share a gloss item either", () => {
    const ctx = ctxWith({ a1: [at("A1", { id: "v-bicycle", word: "bicycle", th: "จักรยาน" })], a2: [at("A2", { id: "v-among", word: "among", th: "จักรยาน" })] });
    expect(checkGlossUniqueness(ctx).filter((p) => p.severity !== "warning").map((p) => p.id)).toEqual(["v-among"]);
  });
  it("gloss-no-headword applies to bonus entries", () => {
    const ctx = ctxWith({ a1: [at("A1", { id: "v-bicycle", word: "bicycle", th: "จักรยาน (bicycle)" })] });
    expect(checkGlossHeadword(ctx).map((p) => p.id)).toContain("v-bicycle"); // (the fixture glosses "คำv-i" of the taught words trip it too)
  });
});

describe("summary", () => {
  it("bonus words are not counted as 'not yet in any lesson' (they are exempt); they are counted on their own", () => {
    const d = data(course, [vocabFile(taught), vocabFile([at("A1", { id: "v-bicycle", word: "bicycle" })], bonusFile("a1"))]);
    expect(summarize(d)).toEqual({ lessons: 2, words: 5, introduced: 5, notIntroduced: 0, bonus: 1, aboveLevel: {} });
  });
});
