import { describe, expect, it } from "vitest";
import { readLesson } from "@/lib/answers/test-content";
import { vocabIdsFor } from "./vocab-ids";

describe("vocabIdsFor", () => {
  it("also returns the word of a use_in_sentence exercise", () => {
    const base = readLesson(6);
    const lesson = { ...base, sections: [...base.sections, { skill: "writing" as const, title: { en: "Write", th: "เขียน" }, exercises: [{ id: "d006-write-09", type: "use_in_sentence" as const, instruction: { th: "แต่งประโยค" }, vocabId: "v-colour", prompt: "เล่าเรื่องสี" }] }] };
    expect(vocabIdsFor(lesson)).toContain("v-colour");
  });

  it("also returns the word of a spell_word exercise (a review day spells a word taught on an earlier day)", () => {
    const base = readLesson(6);
    const lesson = { ...base, sections: [...base.sections, { skill: "listening" as const, title: { en: "Spelling", th: "สะกดคำ" }, exercises: [{ id: "d006-vocab-09", type: "spell_word" as const, instruction: { th: "ฟังแล้วสะกดคำ" }, vocabId: "v-colour" }] }] };
    expect(base.vocab).not.toContain("v-colour");
    expect(vocabIdsFor(lesson)).toContain("v-colour");
  });

  it("returns the lesson vocab", () => {
    const lesson = readLesson(1);
    expect(vocabIdsFor(lesson)).toEqual(expect.arrayContaining(lesson.vocab));
  });

  it("also returns every vocabId named by a vocab_match pair, once", () => {
    const lesson = readLesson(3);
    const fromPairs = lesson.sections.flatMap((s) => s.exercises).flatMap((e) => (e.type === "vocab_match" ? e.pairs.map((p) => p.vocabId) : []));
    expect(fromPairs.length).toBeGreaterThan(0);
    const ids = vocabIdsFor(lesson);
    expect(ids).toEqual(expect.arrayContaining(fromPairs));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
