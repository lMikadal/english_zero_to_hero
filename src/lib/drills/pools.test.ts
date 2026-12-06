import { describe, expect, it } from "vitest";
import { exerciseTypePool, isDrillable, skillPool, vocabDrillWords, vocabPool } from "./pools";
import { choose, dictation, dictationLesson, freeWrite, intro, repeat, section } from "./test-fixtures";

const SEED = "local|weakness:exerciseType:dictation|2026-06-15";
const at = (iso: string) => new Date(iso);

describe("isDrillable", () => {
  it("leaves out cards without an answer and the long challenge tasks", () => {
    expect(isDrillable(dictation(1, 1))).toBe(true);
    expect(isDrillable(repeat(1, 1))).toBe(true);
    expect(isDrillable(intro(1, 1))).toBe(false);
    expect(isDrillable(freeWrite(1, 1))).toBe(false);
  });
});

describe("exerciseTypePool", () => {
  const lessons = [dictationLesson(1, 3), dictationLesson(2, 3), { day: 3, lesson: { sections: [section("listening", [choose(3, 1)])], vocab: [] } }];

  it("takes only exercises of that type from the finished lessons", () => {
    const ids = exerciseTypePool("dictation", lessons, [], SEED).map((i) => i.id);
    expect(ids.sort()).toEqual(["d001-listen-01", "d001-listen-02", "d001-listen-03", "d002-listen-01", "d002-listen-02", "d002-listen-03"]);
  });

  it("puts exercises answered wrong before first, then the least recently done", () => {
    const history = [
      { exerciseId: "d001-listen-01", score: 1, createdAt: at("2026-06-01T00:00:00Z") },
      { exerciseId: "d001-listen-02", score: 1, createdAt: at("2026-06-10T00:00:00Z") },
      { exerciseId: "d001-listen-03", score: 1, createdAt: at("2026-06-05T00:00:00Z") },
      { exerciseId: "d002-listen-01", score: 0, createdAt: at("2026-06-12T00:00:00Z") },
      { exerciseId: "d002-listen-02", score: 0.5, createdAt: at("2026-06-02T00:00:00Z") },
      { exerciseId: "d002-listen-02", score: 1, createdAt: at("2026-06-11T00:00:00Z") }, // wrong once is enough
      { exerciseId: "d002-listen-03", score: null, createdAt: at("2026-06-03T00:00:00Z") }, // ungraded is never "wrong"
    ];
    const ids = exerciseTypePool("dictation", lessons, history, SEED).map((i) => i.id);
    // wrong ones by last time done (02-02 last done 06-11, 02-01 last done 06-12), then the rest by last time done
    expect(ids).toEqual(["d002-listen-02", "d002-listen-01", "d001-listen-01", "d002-listen-03", "d001-listen-03", "d001-listen-02"]);
  });

  it("orders exercises never done before by the seed, the same way every time", () => {
    const a = exerciseTypePool("dictation", lessons, [], SEED).map((i) => i.id);
    expect(exerciseTypePool("dictation", lessons, [], SEED).map((i) => i.id)).toEqual(a);
    const others = ["x1", "x2", "x3", "x4", "x5"].map((s) => exerciseTypePool("dictation", lessons, [], s).map((i) => i.id).join());
    expect(new Set([a.join(), ...others]).size).toBeGreaterThan(1);
  });

  it("marks graded items, keeps the section and gives later days a higher difficulty", () => {
    const pool = exerciseTypePool("dictation", lessons, [], SEED);
    const d1 = pool.find((i) => i.id === "d001-listen-03")!;
    const d2 = pool.find((i) => i.id === "d002-listen-01")!;
    expect(d1.graded).toBe(true);
    expect(d1.day).toBe(1);
    expect(d1.section.skill).toBe("listening");
    expect(d1.difficulty).toBeLessThan(d2.difficulty);
  });
});

describe("skillPool", () => {
  it("takes the skill's exercises from the last 14 finished lesson days only", () => {
    const lessons = Array.from({ length: 16 }, (_, i) => dictationLesson(i + 1, 1));
    const days = skillPool("listening", lessons, SEED).map((i) => i.day).sort((a, b) => a - b);
    expect(days).toEqual(Array.from({ length: 14 }, (_, i) => i + 3));
  });

  it("matches the skill the way attempts are counted: vocab_match and spell_word are vocabulary", () => {
    const lessons = [{
      day: 1,
      lesson: {
        vocab: [],
        sections: [section("writing", [
          { id: "d001-write-01", type: "vocab_match", instruction: { th: "จับคู่" }, pairs: [{ vocabId: "v-a" }, { vocabId: "v-b" }] },
          { id: "d001-write-02", type: "arrange_words", instruction: { th: "เรียง" }, words: ["a", "b"], answer: "a b" },
        ])],
      },
    }];
    expect(skillPool("vocabulary", lessons, SEED).map((i) => i.id)).toEqual(["d001-write-01"]);
    expect(skillPool("writing", lessons, SEED).map((i) => i.id)).toEqual(["d001-write-02"]);
  });

  it("mixes the exercise types (one of each type in turn)", () => {
    const lessons = [{ day: 1, lesson: { vocab: [], sections: [section("listening", [dictation(1, 1), dictation(1, 2), dictation(1, 3), choose(1, 4), choose(1, 5), choose(1, 6)])] } }];
    const types = skillPool("listening", lessons, SEED).map((i) => i.exercise.type);
    for (let i = 1; i < types.length; i++) expect(types[i]).not.toBe(types[i - 1]);
  });
});

describe("vocabDrillWords", () => {
  const taughtDay = new Map([["v-cat", 1], ["v-dog", 2], ["v-sun", 3], ["v-red", 4]]);

  it("starts with the weak word, then other weak words, then often forgotten ones, taught words only, no repeats", () => {
    expect(vocabDrillWords({ target: "v-cat", taughtDay, weakVocab: ["v-cat", "v-sun", "v-zzz"], forgotten: ["v-sun", "v-dog"] })).toEqual(["v-cat", "v-sun", "v-dog"]);
  });

  it("is empty when the weak word is not a taught word of a finished lesson", () => {
    expect(vocabDrillWords({ target: "v-zzz", taughtDay, weakVocab: ["v-cat"], forgotten: [] })).toEqual([]);
  });

  it("stops at the maximum", () => {
    expect(vocabDrillWords({ target: "v-cat", taughtDay, weakVocab: ["v-dog", "v-sun", "v-red"], forgotten: [], max: 2 })).toEqual(["v-cat", "v-dog"]);
  });

  it("keeps one card per English word (the bank has v-switch and v-switch-verb): the first one, so the weak word wins", () => {
    const t = new Map([["v-cat", 1], ["v-switch", 2], ["v-switch-verb", 3], ["v-dog", 4], ["v-dog-verb", 5]]);
    const words: Record<string, string> = { "v-cat": "cat", "v-switch": "switch", "v-switch-verb": "Switch", "v-dog": "dog", "v-dog-verb": "dog" };
    const word = (id: string) => words[id] ?? null;
    expect(vocabDrillWords({ target: "v-switch-verb", taughtDay: t, weakVocab: ["v-cat", "v-switch"], forgotten: ["v-dog-verb", "v-dog"], word })).toEqual(["v-switch-verb", "v-cat", "v-dog-verb"]);
  });
});

describe("vocabPool", () => {
  const words = ["v-cat", "v-dog", "v-sun", "v-red", "v-big", "v-hat"].map((id, i) => ({ id, word: id.slice(2), day: i + 1 }));

  it("has one spell and one sentence item per word and match items in two different groupings", () => {
    const pool = vocabPool(words, SEED);
    expect(pool.filter((i) => i.exercise.type === "spell_word")).toHaveLength(6);
    expect(pool.filter((i) => i.exercise.type === "use_in_sentence")).toHaveLength(6);
    const matches = pool.filter((i) => i.exercise.type === "vocab_match");
    expect(matches.length).toBeGreaterThanOrEqual(3);
    expect(new Set(pool.map((i) => i.id)).size).toBe(pool.length);
    for (const m of matches) if (m.exercise.type === "vocab_match") expect(m.exercise.pairs.length).toBeGreaterThanOrEqual(2);
  });

  it("puts the weak word first among the spell and sentence items", () => {
    const pool = vocabPool(words, SEED);
    expect(pool.find((i) => i.exercise.type === "spell_word")?.id).toBe("g.spell.v-cat");
    expect(pool.find((i) => i.exercise.type === "use_in_sentence")?.id).toBe("g.use.v-cat");
  });

  it("makes no match item from a single word", () => {
    const pool = vocabPool(words.slice(0, 1), SEED);
    expect(pool.map((i) => i.id)).toEqual(["g.use.v-cat", "g.spell.v-cat"]);
  });
});
