// @vitest-environment node
// The sound drill files content/drills/phoneme-<code>.json (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง").
import { describe, expect, it } from "vitest";
import { EXERCISE_ID_PATTERN, PHONEME_DRILL_ID_PATTERN, phonemeDrillExerciseSchema, phonemeDrillSchema, phonemeDrillIdKind } from "./schema";

const instruction = { th: "ฟังแล้วเลือกคำที่ได้ยิน" };
const pair = { id: "pth-pair-01", type: "minimal_pair", instruction, phonemes: ["th"], difficulty: 1, pairs: [{ a: "three", b: "tree", answer: "a" }] };
const listen = {
  id: "pth-listen-01", type: "listen_choose", instruction, phonemes: ["th"], difficulty: 2, audioText: "three",
  question: { en: "Which word do you hear?", th: "ได้ยินคำไหน" }, choices: ["three", "tree", "free"], answer: 0,
};
const say = { id: "pth-say-01", type: "repeat_after_me", instruction: { th: "ฟังแล้วพูดตาม" }, phonemes: ["th"], difficulty: 1, text: "three", ipa: "/θriː/" };
/** A copy of `o` without `key`. */
const without = (o: Record<string, unknown>, key: string) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
const validDrill = {
  phoneme: "th", ipa: "/θ/", contrast: ["/t/", "/s/"], title: { en: "The sound /θ/", th: "เสียง /θ/" },
  tipTh: "แลบปลายลิ้นออกมาระหว่างฟัน แล้วเป่าลม", glossary: { tenth: { ipa: { us: "/tenθ/", uk: "/tenθ/" }, th: "ที่สิบ" } },
  exercises: [pair, listen, say],
};

describe("phonemeDrillSchema", () => {
  it("accepts a header and a flat list of minimal_pair, listen_choose and repeat_after_me items", () => {
    const r = phonemeDrillSchema.safeParse(validDrill);
    expect(r.success).toBe(true);
  });

  it("glossary and contrast are optional", () => {
    expect(phonemeDrillSchema.safeParse(without(without(validDrill, "glossary"), "contrast")).success).toBe(true);
  });

  it("is strict at every level (a typo is an error)", () => {
    expect(phonemeDrillSchema.safeParse({ ...validDrill, tip: "x" }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, exercises: [{ ...pair, focus: "th" }] }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, glossary: { tenth: { ipa: { us: "/tenθ/", uk: "/tenθ/" }, th: "ที่สิบ", en: "tenth" } } }).success).toBe(false);
  });

  it("needs Thai in tipTh, title.th and the glossary", () => {
    expect(phonemeDrillSchema.safeParse({ ...validDrill, tipTh: "tongue out" }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, glossary: { tenth: { ipa: { us: "/tenθ/", uk: "/tenθ/" }, th: "tenth" } } }).success).toBe(false);
  });

  it("the code is lower-case letters and the ipa and contrast are single symbols between slashes", () => {
    expect(phonemeDrillSchema.safeParse({ ...validDrill, phoneme: "used to" }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, phoneme: "-ed" }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, ipa: "θ" }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, contrast: ["/t/ /s/"] }).success).toBe(false);
  });

  it("takes an optional ipaUk (the UK symbol of a vowel that differs by accent) and alsoIpa (more sequences of the lesson)", () => {
    expect(phonemeDrillSchema.safeParse({ ...validDrill, phoneme: "aa", ipa: "/ɑː/", ipaUk: "/ɒ/" }).success).toBe(true);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, phoneme: "st", ipa: "/st/", alsoIpa: ["/sk/", "/sp/"] }).success).toBe(true);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, ipaUk: "ɒ" }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, alsoIpa: [] }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, alsoIpa: ["/sk/ /sp/"] }).success).toBe(false);
  });

  it("symbols: no tie bar, no combining mark, no r after a vowel; ipaUk as long as ipa; alsoIpa unique and the same kind as ipa", () => {
    const st = { ...validDrill, phoneme: "st", ipa: "/st/" };
    expect(phonemeDrillSchema.safeParse({ ...validDrill, ipa: "/t͡ʃ/" }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, contrast: ["/ɑ̃/"] }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, contrast: ["/ɑːr/"] }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, phoneme: "ou", ipa: "/oʊ/", ipaUk: "/əʊə/" }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...st, alsoIpa: ["/sk/", "/sk/"] }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...st, alsoIpa: ["/ɪz/"] }).success).toBe(false);
    expect(phonemeDrillSchema.safeParse({ ...st, alsoIpa: ["/sk/"] }).success).toBe(true);
    expect(phonemeDrillSchema.safeParse({ ...validDrill, ipa: "/tʃ/", contrast: ["/dʒ/", "/ʃ/"] }).success).toBe(true);
  });

  it("glossary keys are lower-case words", () => {
    expect(phonemeDrillSchema.safeParse({ ...validDrill, glossary: { Tenth: validDrill.glossary.tenth } }).success).toBe(false);
  });
});

describe("phonemeDrillExerciseSchema", () => {
  it("requires difficulty 1-3 and phonemes on every item", () => {
    for (const bad of [{ ...pair, difficulty: 0 }, { ...pair, difficulty: 4 }, { ...pair, difficulty: 1.5 }]) {
      expect(phonemeDrillExerciseSchema.safeParse(bad).success).toBe(false);
    }
    expect(phonemeDrillExerciseSchema.safeParse(without(pair, "difficulty")).success).toBe(false);
    expect(phonemeDrillExerciseSchema.safeParse(without(pair, "phonemes")).success).toBe(false);
  });

  it("only takes the three sound types (no new exercise component)", () => {
    expect(phonemeDrillExerciseSchema.safeParse({ ...listen, type: "dictation" }).success).toBe(false);
    expect(phonemeDrillExerciseSchema.safeParse({ id: "pth-say-02", type: "phoneme_intro", instruction, phonemes: ["th"], difficulty: 1, phoneme: "th", ipa: "/θ/", tipTh: "ลิ้น", examples: ["three"] }).success).toBe(false);
  });

  it("takes p<code>-<kind>-NN ids only, never a lesson or checkpoint id", () => {
    expect(phonemeDrillExerciseSchema.safeParse({ ...pair, id: "d015-pron-02" }).success).toBe(false);
    expect(phonemeDrillExerciseSchema.safeParse({ ...pair, id: "c030-pron-01" }).success).toBe(false);
  });
});

describe("PHONEME_DRILL_ID_PATTERN", () => {
  it("matches p<code>-pair|listen|say-NN and never a lesson/checkpoint id (and the reverse)", () => {
    for (const id of ["pth-pair-01", "pdh-listen-12", "pv-say-03"]) {
      expect(PHONEME_DRILL_ID_PATTERN.test(id)).toBe(true);
      expect(EXERCISE_ID_PATTERN.test(id)).toBe(false);
    }
    for (const id of ["d015-pron-02", "c030-listen-01", "pth-pron-01", "pTH-pair-01", "p-pair-01", "pth-pair-1", "g.spell.v-cat"]) {
      expect(PHONEME_DRILL_ID_PATTERN.test(id)).toBe(false);
    }
  });

  it("the second segment is never `vocab` (attemptSkill would read it as a vocabulary item)", () => {
    expect(PHONEME_DRILL_ID_PATTERN.test("pth-vocab-01")).toBe(false);
  });

  it("names the code and the kind of each id", () => {
    expect(phonemeDrillIdKind("pth-pair-01")).toEqual({ code: "th", kind: "pair" });
    expect(phonemeDrillIdKind("d015-pron-02")).toBeNull();
  });
});
