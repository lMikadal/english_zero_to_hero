import { describe, expect, it } from "vitest";
import { EXERCISE_TYPES } from "@/lib/content/schema";
import { SKILLS } from "@/db/schema";
import { cefrLabel, EXERCISE_TYPE_LABEL_TH, SKILL_LABEL_TH, weakPointLabel } from "./labels";

const lookups = {
  word: (id: string) => (id === "v-cat" ? "cat" : null),
  ipa: (code: string) => (code === "dh" ? "/ð/" : null),
};

describe("cefrLabel", () => {
  it("Pre-A1 for the starting level, the level itself otherwise", () => {
    expect(cefrLabel("preA1")).toBe("Pre-A1");
    expect(cefrLabel("A2+")).toBe("A2+");
    expect(cefrLabel("B1")).toBe("B1");
  });
});

describe("Thai labels", () => {
  it("every exercise type and every attempt skill has a Thai label", () => {
    for (const t of EXERCISE_TYPES) expect(EXERCISE_TYPE_LABEL_TH[t]).toMatch(/[ก-๙]/);
    for (const s of SKILLS) expect(SKILL_LABEL_TH[s]).toMatch(/[ก-๙]/);
  });
});

describe("weakPointLabel", () => {
  it("a sound shows its IPA from the lessons, or the code when no lesson gives one", () => {
    expect(weakPointLabel({ angle: "phoneme", key: "phoneme:dh" }, lookups)).toEqual({ th: "เสียง /ð/", en: null });
    expect(weakPointLabel({ angle: "phoneme", key: "phoneme:zz" }, lookups)).toEqual({ th: "เสียง zz", en: null });
  });

  it("stress and intonation are prosody, named in Thai (docs/PROGRESS.md note)", () => {
    expect(weakPointLabel({ angle: "phoneme", key: "phoneme:stress" }, lookups)).toEqual({ th: "การเน้นเสียง", en: null });
    expect(weakPointLabel({ angle: "phoneme", key: "phoneme:intonation" }, lookups)).toEqual({ th: "เสียงสูงต่ำ", en: null });
  });

  it("a word shows the English word (marked as English), or its id when it is not in the bank", () => {
    expect(weakPointLabel({ angle: "vocab", key: "vocab:v-cat" }, lookups)).toEqual({ th: "คำว่า", en: "cat" });
    expect(weakPointLabel({ angle: "vocab", key: "vocab:v-gone" }, lookups)).toEqual({ th: "คำว่า v-gone", en: null });
  });

  it("an exercise type and a skill use their Thai names; an unknown value is shown as it is", () => {
    expect(weakPointLabel({ angle: "exerciseType", key: "dictation" }, lookups)).toEqual({ th: "เขียนตามคำบอก", en: null });
    expect(weakPointLabel({ angle: "exerciseType", key: "something_new" }, lookups)).toEqual({ th: "something_new", en: null });
    expect(weakPointLabel({ angle: "skill", key: "listening" }, lookups)).toEqual({ th: "ทักษะการฟัง", en: null });
    expect(weakPointLabel({ angle: "skill", key: "juggling" }, lookups)).toEqual({ th: "ทักษะ juggling", en: null });
  });
});
