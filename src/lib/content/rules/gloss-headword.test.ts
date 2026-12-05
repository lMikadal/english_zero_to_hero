// @vitest-environment node
import { describe, expect, it } from "vitest";
import { formatProblem } from "../loader";
import { buildContext } from "./context";
import { checkGlossHeadword, GLOSS_HEADWORD_RULE } from "./gloss-headword";
import { data, vocabFile, vocabItem, type WordSpec } from "./test-support";

const run = (...specs: WordSpec[]) => checkGlossHeadword(buildContext(data([], [vocabFile(specs.map(vocabItem))])));

describe("checkGlossHeadword", () => {
  it("flags a gloss that contains its own headword (the Thai->English card would print its answer)", () => {
    const out = run({ id: "v-despite", word: "despite", th: "แม้จะ ... (despite + คำนาม / -ing)" });
    expect(out).toHaveLength(1);
    expect(out[0].rule).toBe(GLOSS_HEADWORD_RULE);
    expect(out[0].severity).toBeUndefined();
    const msg = formatProblem(out[0]);
    expect(msg).toContain("content/vocab/oxford-3000/a1.json [v-despite]");
    expect(msg).toContain('"despite"');
  });
  it("is case-insensitive and also flags a usage example that contains the headword in a longer phrase", () => {
    expect(run({ id: "v-shame", word: "shame", th: "เรื่องน่าเสียดาย (What a Shame!)" })).toHaveLength(1);
    expect(run({ id: "v-home", word: "home", th: "บ้าน (at home = ที่บ้าน)" })).toHaveLength(1);
  });
  it("flags a listed form (plural, past, adjective, US spelling, each part of a / list, a two-word form as a phrase)", () => {
    expect(run({ id: "v-shoe", word: "shoe", th: "รองเท้า (คู่ = shoes)", forms: { plural: "shoes" } })).toHaveLength(1);
    expect(run({ id: "v-stress", word: "stress", th: "ความเครียด (stressed = เครียด)", forms: { adjective: "stressed" } })).toHaveLength(1);
    expect(run({ id: "v-favour", word: "favour", th: "ความช่วยเหลือ (favor)", forms: { usSpelling: "favor" } })).toHaveLength(1);
    expect(run({ id: "v-be", word: "be", th: "เป็น (รูปพื้นฐานของ am / is / are)", forms: { present: "am / is / are" } })).toHaveLength(1);
    expect(run({ id: "v-fluent", word: "fluent", th: "คล่อง (more fluent)", forms: { comparative: "more fluent" } })).toHaveLength(1);
  });
  it("flags a multi-word or apostrophe headword as a whole phrase", () => {
    expect(run({ id: "v-o-clock", word: "o'clock", th: "โมงตรง (seven o'clock)" })).toHaveLength(1);
    expect(run({ id: "v-give-up", word: "give up", th: "เลิก (give up smoking)" })).toHaveLength(1);
  });
  it("is quiet for other English words used as hints, a word hidden inside a longer word, and non-word form markers", () => {
    expect(run({ id: "v-than", word: "than", th: "กว่า (ใช้หลังคำเปรียบเทียบ เช่น bigger ...)" })).toEqual([]);
    expect(run({ id: "v-in", word: "in", th: "ใน (ไม่ใช่ inside)" })).toEqual([]);
    expect(run({ id: "v-mind", word: "mind", th: "ถือสา (ตามด้วย -ing)", forms: { pattern: "ing" } })).toEqual([]);
    expect(run({ id: "v-born", word: "born", th: "เกิด", forms: { gradable: "no" } })).toEqual([]);
    expect(run({ id: "v-fluent", word: "fluent", th: "มากกว่า (more + คำคุณศัพท์)", forms: { comparative: "more fluent" } })).toEqual([]);
  });
  it("checks the whole bank, taught or not", () => {
    expect(run({ id: "v-later", word: "later", th: "ทีหลัง (see you later)" })).toHaveLength(1);
  });
});
