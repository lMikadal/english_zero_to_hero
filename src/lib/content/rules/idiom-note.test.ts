// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { LoadedLesson } from "../loader";
import { isIdiomNote, type Exercise } from "../schema";
import { buildContext } from "./context";
import { checkGrammarNote, checkGrammarNoteRequired } from "./grammar-note";
import { GRAMMAR_STRUCTURES, checkGrammarNotYet } from "./grammar-not-yet";
import { checkGrammarNoteLength } from "./grammar-note-length";
import {
  IDIOM_MAX_NOTES_PER_LESSON, IDIOM_MAX_NOTES_PER_WEEK, IDIOM_MAX_PER_NOTE, IDIOM_NOTE_COUNT_RULE, IDIOM_NOTE_RULE,
  checkIdiomNote, checkIdiomNoteCount, checkIdiomOnce, idiomWordsOf,
} from "./idiom-note";
import { checkTaughtWords } from "./taught-words";
import { checkNewWordsPerDay } from "./word-load";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const TEST_WORDS = ["the", "test", "was", "a", "we", "met", "and", "told", "jokes", "to", "i", "she", "am", "like", "tea", "my", "mind", "made", "up", "today"];
const bank = TEST_WORDS.map((w) => vocabItem({ id: `v-${w}`, word: w, pos: "noun" }));

const idiom = (day: number, over: Record<string, unknown> = {}, n = 1): Exercise => ({
  id: exId(day, "read", n), type: "grammar_note", instruction, titleTh: "สำนวนประจำสัปดาห์", bodyTh: "สำนวนใช้ในการพูดแบบเป็นกันเอง",
  table: [["สำนวน", "ความหมาย"], ["piece of cake", "ง่ายมาก"], ["break the ice", "ทำลายความอึดอัดตอนเริ่มคุย"]],
  examples: [{ en: "The test was a piece of cake.", th: "ข้อสอบง่ายมาก" }, { en: "We told jokes to break the ice.", th: "เราเล่าเรื่องตลกเพื่อละลายความอึดอัด" }],
  structures: ["idiom"], ...over,
}) as Exercise;
const grammar = (day: number, n = 1): Exercise => ({
  id: exId(day, "read", n), type: "grammar_note", instruction, titleTh: "กริยาเติม s", bodyTh: "อธิบาย",
  examples: [{ en: "She likes tea.", th: "เธอชอบชา" }], structures: ["third-person-s"],
}) as Exercise;
const say = (day: number, text: string, n = 1): Exercise => ({ id: exId(day, "speak", n), type: "repeat_after_me", instruction, text });
const lessonWith = (day: number, sections: Exercise[][], skills: string[] = [], vocab: string[] = bank.map((v) => v.id)): LoadedLesson => {
  const f = lessonFile(day, vocab, sections[0]);
  f.lesson.week = Math.ceil(day / 7);
  f.lesson.sections = sections.map((exs, i) => ({ skill: (skills[i] ?? "reading") as never, title: { en: "x", th: "ก" }, exercises: exs }));
  return f;
};
const ctxOf = (ls: LoadedLesson[]) => buildContext(data(ls, [vocabFile(bank)]));
const DAY = 281;

describe("isIdiomNote", () => {
  it("is a grammar_note whose structures name the idiom box", () => {
    expect(isIdiomNote(idiom(DAY))).toBe(true);
    expect(isIdiomNote(grammar(DAY))).toBe(false);
    expect(isIdiomNote(say(DAY, "I like tea."))).toBe(false);
  });
  it("idiom is not a grammar structure: no gate, no day", () => {
    expect(GRAMMAR_STRUCTURES.idiom).toBeUndefined();
  });
  it("the limits are the approved ones (CURRICULUM 7: a box of 2 idioms a week)", () => {
    expect([IDIOM_MAX_PER_NOTE, IDIOM_MAX_NOTES_PER_LESSON, IDIOM_MAX_NOTES_PER_WEEK]).toEqual([2, 1, 2]);
  });
  it("idiomWordsOf lists the words of the idioms (column 1 of the table, header excluded)", () => {
    expect(idiomWordsOf(idiom(DAY))).toEqual(["piece", "of", "cake", "break", "the", "ice"]);
  });
});

describe("grammar-note treats an idiom box as a box, not a grammar card", () => {
  it("accepts structures [\"idiom\"] and does not require the box to be first in its section", () => {
    const l = lessonWith(DAY, [[grammar(DAY), say(DAY, "I like tea."), idiom(DAY, {}, 2)]]);
    expect(checkGrammarNote(ctxOf([l]))).toEqual([]);
  });
  it("still keeps it out of a pronunciation section and checks the Thai header", () => {
    const out = checkGrammarNote(ctxOf([lessonWith(DAY, [[idiom(DAY, { table: [["idiom", "ความหมาย"], ["piece of cake", "ง่ายมาก"]], examples: [{ en: "The test was a piece of cake.", th: "ง่ายมาก" }] })]], ["pronunciation"])]));
    expect(out.map((p) => p.message).join("\n")).toContain("pronunciation");
    expect(out.map((p) => p.message).join("\n")).toContain('"idiom"');
  });
  it("an idiom box needs no grammar card and makes no grammar day (new-words-per-day counts grammar cards only)", () => {
    const ten = Array.from({ length: 10 }, (_, i) => `v-${TEST_WORDS[i]}`);
    expect(checkNewWordsPerDay(ctxOf([lessonWith(DAY, [[say(DAY, "I like tea."), idiom(DAY, {}, 2)]], [], ten)]))).toEqual([]);
    expect(checkNewWordsPerDay(ctxOf([lessonWith(DAY, [[grammar(DAY), say(DAY, "I like tea.")]], [], ten)]))).toHaveLength(1);
    expect(checkGrammarNoteRequired(ctxOf([lessonWith(DAY, [[say(DAY, "I like tea."), idiom(DAY, {}, 2)]])]))).toEqual([]);
  });
  it("grammar-not-yet has no gate for it", () => {
    expect(checkGrammarNotYet(ctxOf([lessonWith(DAY, [[say(DAY, "I like tea."), idiom(DAY, {}, 2)]])]))).toEqual([]);
  });
  it("grammar-note-length applies (bodyTh over 400 raw characters is an error)", () => {
    const out = checkGrammarNoteLength(ctxOf([lessonWith(DAY, [[idiom(DAY, { bodyTh: "ก".repeat(401) })]])]));
    expect(out).toHaveLength(1);
    expect(out[0].severity).toBeUndefined();
  });
});

describe("idiom-note (ERROR): the shape of an idiom box", () => {
  const run = (ex: Exercise) => checkIdiomNote(ctxOf([lessonWith(DAY, [[say(DAY, "I like tea."), ex]])]));
  const one = (ex: Exercise) => { const out = run(ex); expect(out, JSON.stringify(out)).toHaveLength(1); expect(out[0]).toMatchObject({ rule: IDIOM_NOTE_RULE, id: ex.id }); expect(out[0].severity).toBeUndefined(); return out[0].message; };

  it("passes a box of two idioms, each with a Thai meaning and one example that uses it", () => {
    expect(run(idiom(DAY))).toEqual([]);
  });
  it("passes a box of one idiom", () => {
    expect(run(idiom(DAY, { table: [["สำนวน", "ความหมาย"], ["piece of cake", "ง่ายมาก"]], examples: [{ en: "The test was a piece of cake.", th: "ข้อสอบง่ายมาก" }] }))).toEqual([]);
  });
  it("ignores grammar cards", () => {
    expect(run(grammar(DAY))).toEqual([]);
  });
  it("flags idiom mixed with a grammar structure", () => {
    expect(one(idiom(DAY, { structures: ["idiom", "has"] }))).toContain('only ["idiom"]');
  });
  it("flags a box without a table", () => {
    expect(one(idiom(DAY, { table: undefined }))).toContain("table");
  });
  it("flags more than 2 idioms, and a header with no idiom row", () => {
    const three = [["สำนวน", "ความหมาย"], ["piece of cake", "ง่ายมาก"], ["break the ice", "ละลายความอึดอัด"], ["make up your mind", "ตัดสินใจ"]];
    const ex3 = [{ en: "The test was a piece of cake.", th: "ก" }, { en: "We told jokes to break the ice.", th: "ข" }, { en: "I made up my mind.", th: "ค" }];
    expect(one(idiom(DAY, { table: three, examples: ex3 }))).toContain("1-2 idioms");
    expect(one(idiom(DAY, { table: [["สำนวน", "ความหมาย"]] }))).toContain("1-2 idioms");
  });
  it("flags a table that is not 2 columns (idiom, Thai meaning)", () => {
    expect(one(idiom(DAY, { table: [["สำนวน", "ความหมาย", "หมายเหตุ"], ["piece of cake", "ง่ายมาก", "-"], ["break the ice", "ทำลายความอึดอัด", "-"]] }))).toContain("2 cells");
  });
  it("flags an idiom cell with Thai and a meaning cell without Thai", () => {
    expect(one(idiom(DAY, { table: [["สำนวน", "ความหมาย"], ["piece of cake ง่าย", "ง่ายมาก"], ["break the ice", "ทำลายความอึดอัด"]] }))).toContain("English");
    expect(one(idiom(DAY, { table: [["สำนวน", "ความหมาย"], ["piece of cake", "very easy"], ["break the ice", "ทำลายความอึดอัด"]] }))).toContain("Thai");
  });
  it("flags a box whose examples are not one per idiom", () => {
    expect(one(idiom(DAY, { examples: [{ en: "The test was a piece of cake.", th: "ก" }] }))).toContain("one example per idiom");
  });
  it("flags an example that does not use its idiom (examples follow the table order)", () => {
    const out = run(idiom(DAY, { examples: [{ en: "We told jokes to break the ice.", th: "ก" }, { en: "The test was a piece of cake.", th: "ข" }] }));
    expect(out.map((p) => p.rule)).toEqual([IDIOM_NOTE_RULE, IDIOM_NOTE_RULE]);
    expect(out[0].message).toContain("examples[0]");
    expect(out[0].message).toContain('"piece of cake"');
    expect(out[1].message).toContain('"break the ice"');
  });
  it("lets the first word of the idiom change form and a possessive follow the speaker", () => {
    const table = [["สำนวน", "ความหมาย"], ["break the ice", "ทำลายความอึดอัด"], ["make up your mind", "ตัดสินใจ"]];
    expect(run(idiom(DAY, { table, examples: [{ en: "She broke the ice.", th: "ก" }, { en: "I made up my mind today.", th: "ข" }] }))).toEqual([]);
  });
});

describe("idiom-note-count (WARNING): at most 1 box a lesson and 2 a week", () => {
  const warnings = (ls: LoadedLesson[]) => checkIdiomNoteCount(ctxOf(ls));
  it("allows one box on each of two days of a week", () => {
    expect(warnings([lessonWith(281, [[idiom(281)]]), lessonWith(283, [[idiom(283)]])])).toEqual([]);
  });
  it("warns on a second box in one lesson", () => {
    const out = warnings([lessonWith(DAY, [[idiom(DAY)], [idiom(DAY, {}, 2)]], ["reading", "writing"])]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: IDIOM_NOTE_COUNT_RULE, severity: "warning", id: "d281-read-02" });
    expect(out[0].message).toContain("one idiom box per lesson");
  });
  it("warns on a third box in one week, naming the week", () => {
    const out = warnings([lessonWith(281, [[idiom(281)]]), lessonWith(282, [[idiom(282)]]), lessonWith(283, [[idiom(283)]])]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: IDIOM_NOTE_COUNT_RULE, severity: "warning", id: "d283-read-01" });
    expect(out[0].message).toContain("week 41");
  });
});

describe("taught-words: the idiom's own words are allowed inside its box only", () => {
  it("lets the example and the table use the idiom's words (and their -s/-ed/-ing forms)", () => {
    const ex = idiom(DAY, { examples: [{ en: "The test was a piece of cake.", th: "ก" }, { en: "She breaks the ice.", th: "ข" }] });
    expect(checkTaughtWords(ctxOf([lessonWith(DAY, [[say(DAY, "The test."), ex]])]))).toEqual([]);
  });
  it("still flags any other untaught word in the example", () => {
    const ex = idiom(DAY, { examples: [{ en: "The exam was a piece of cake.", th: "ก" }, { en: "We told jokes to break the ice.", th: "ข" }] });
    const out = checkTaughtWords(ctxOf([lessonWith(DAY, [[say(DAY, "The test."), ex]])]));
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain('"exam"');
    expect(out[0].message).not.toContain('"cake"');
  });
  it("does not exempt the idiom's words outside the box", () => {
    const out = checkTaughtWords(ctxOf([lessonWith(DAY, [[say(DAY, "A piece of cake."), idiom(DAY, {}, 2)]])]));
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe("d281-speak-01");
    expect(out[0].message).toContain('"cake"');
  });
});

describe("idiom-once (error, review PR 125): an idiom is taught in one idiom box only, course-wide", () => {
  const ctxOf = (lessons: LoadedLesson[]) => buildContext(data(lessons, [vocabFile(bank)]));
  it("is an error on the second box with the same idiom (case and spaces ignored), quiet on different idioms", () => {
    const again = idiom(300, { table: [["สำนวน", "ความหมาย"], ["Break the  ice", "ทำลายความอึดอัด"]], examples: [{ en: "We told jokes to break the ice.", th: "ก" }] });
    expect(checkIdiomOnce(ctxOf([lessonFile(281, [], [idiom(281)]), lessonFile(300, [], [again])])).map((p) => `${p.rule}:${p.severity ?? "error"}:${p.id}`)).toEqual(["idiom-once:error:d300-read-01"]);
    expect(checkIdiomOnce(ctxOf([lessonFile(281, [], [idiom(281)])]))).toEqual([]);
  });
});
