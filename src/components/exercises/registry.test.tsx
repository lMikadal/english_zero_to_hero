import fs from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { vocabIdsFor } from "@/app/(learn)/day/[day]/vocab-ids";
import { SUPPORTED_TYPES } from "@/lib/answers/grade";
import { readLesson } from "@/lib/answers/test-content";
import { lessonSchema, type Lesson } from "@/lib/content/schema";
import { getVocabLookup } from "@/lib/content/repo";
import { AudioProvider } from "@/lib/audio/context";
import { createSilentAudioSource } from "@/lib/audio/source";
import { canPlay, isRegistered, REGISTERED_TYPES, renderExercise } from "./registry";

// Every lesson file that exists for week 1, read from disk (not a hand-kept list).
const lessonsDir = path.resolve(import.meta.dirname, "../../../content/lessons");
const week1: Lesson[] = [1, 2, 3, 4, 5, 6, 7].map((d) => {
  const file = path.join(lessonsDir, `day-${String(d).padStart(3, "0")}.json`);
  return lessonSchema.parse(JSON.parse(fs.readFileSync(file, "utf8")));
});

describe("registry", () => {
  it("registers the 13 types used in week 1, the grammar_note card, spell_word, use_in_sentence and roleplay", () => {
    expect([...REGISTERED_TYPES].sort()).toEqual([...SUPPORTED_TYPES].sort());
    expect(REGISTERED_TYPES).toHaveLength(17);
    expect(isRegistered("spell_word")).toBe(true);
    expect(isRegistered("use_in_sentence")).toBe(true);
    expect(isRegistered("roleplay")).toBe(true);
  });

  describe("canPlay: what the players ask (a registered type whose content this version can play)", () => {
    const bi = { en: "Hello.", th: "สวัสดี" };
    const bare = { id: "d173-speak-03", type: "roleplay" as const, instruction: { th: "ฝึกสนทนา" }, scenario: bi, aiRole: "a friend", goals: [bi] };
    const turn = { partner: { en: "Hello! How are you?" }, sample: { en: "I am fine.", th: "สบายดี" } };
    it("a roleplay without turns is not playable (the player shows it as unsupported); with turns it is, and it renders", () => {
      expect(canPlay(bare)).toBe(false);
      const scripted = { ...bare, turns: [turn, turn, turn] };
      expect(canPlay(scripted)).toBe(true);
      const view = render(<AudioProvider source={createSilentAudioSource()}>{renderExercise(scripted, { vocab: {}, onAnswer: () => {}, onContinue: () => {} })}</AudioProvider>);
      expect(view.container.textContent).toContain("Hello! How are you?");
      view.unmount();
    });
    it("every exercise of week 1 is playable", () => {
      expect(week1.flatMap((l) => l.sections.flatMap((s) => s.exercises)).every(canPlay)).toBe(true);
    });
  });

  it("use_in_sentence renders from the page's vocab lookup, which carries the part of speech, the forms and two examples", () => {
    const vocab = getVocabLookup(["v-meet"]);
    expect(vocab["v-meet"]).toMatchObject({ pos: "verb", forms: expect.objectContaining({ past: "met" }) });
    expect(vocab["v-meet"].examples!.length).toBeGreaterThan(0);
    expect(vocab["v-meet"].examples!.length).toBeLessThanOrEqual(2);
    const out = renderExercise({ id: "d172-write-06", type: "use_in_sentence", instruction: { th: "แต่งประโยค" }, vocabId: "v-meet", prompt: "เล่าว่าพบใคร" }, { vocab, onAnswer: () => {}, onContinue: () => {} });
    const view = render(<AudioProvider source={createSilentAudioSource()}>{out}</AudioProvider>);
    expect(view.container.textContent).toContain("meet");
    view.unmount();
  });

  it("spell_word renders from the page's vocab lookup, which carries the spellings its grading needs", () => {
    const vocab = getVocabLookup(["v-colour"]);
    expect(vocab["v-colour"].spellings).toEqual(["colour", "color"]);
    const out = renderExercise({ id: "d161-vocab-01", type: "spell_word", instruction: { th: "ฟังแล้วสะกดคำ" }, vocabId: "v-colour" }, { vocab, onAnswer: () => {}, onContinue: () => {} });
    const view = render(<AudioProvider source={createSilentAudioSource()}>{out}</AudioProvider>);
    expect(view.container.textContent).toContain("สี");
    view.unmount();
  });

  it("only registers types the contract can grade", () => {
    for (const t of REGISTERED_TYPES) expect(SUPPORTED_TYPES).toContain(t);
  });

  it("has the same lessons on disk as test-content (guards the walk below)", () => {
    expect(week1.map((l) => l.day)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(readLesson(7).day).toBe(7);
  });

  describe.each(week1.map((l) => [l.day, l] as const))("day %i", (_day, lesson) => {
    const vocab = getVocabLookup(vocabIdsFor(lesson));
    const exercises = lesson.sections.flatMap((s) => s.exercises);

    it("contains only registered exercise types", () => {
      expect(exercises.filter((e) => !isRegistered(e.type)).map((e) => `${e.id}:${e.type}`)).toEqual([]);
    });

    it("renders every exercise without throwing, given the page's vocab lookup", () => {
      for (const exercise of exercises) {
        const out = renderExercise(exercise, { vocab, onAnswer: () => {}, onContinue: () => {} });
        expect(out, exercise.id).not.toBeNull();
        const view = render(<AudioProvider source={createSilentAudioSource()}>{out}</AudioProvider>);
        expect(view.container.textContent, exercise.id).not.toBe("");
        view.unmount();
      }
    });
  });
});
