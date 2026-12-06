// @vitest-environment node
// A bonus entry may share its headword with a taught word (another part of speech: docs/CONTENT_SCHEMA.md "ชุดคำเสริม").
// It must never change what the validator says about the course: every rule that reads lesson text sees the course bank
// only, so a bonus "cat" verb cannot lend its IPA, forms or part of speech to the taught "cat" noun.
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isBonusFile } from "@/lib/bonus/config";
import { readContent, type ContentData, type Problem } from "../loader";
import type { Exercise, VocabItem } from "../schema";
import { checkContent } from "../validate";
import { buildContext } from "./context";
import { checkContentRules } from "./index";
import { surfaceForms } from "./lexicon";
import { data, exId, lessonFile, vocabFile, vocabItem } from "./test-support";

const courseOnly = (problems: Problem[]) => problems.filter((p) => !isBonusFile(p.file)).map((p) => JSON.stringify(p)).sort();
const withBonus = (d: ContentData, items: VocabItem[]): ContentData => ({ ...d, vocab: [...d.vocab, vocabFile(items, "content/vocab/oxford-3000-bonus/a1.json")] });

describe("a same-headword bonus entry does not change the course results", () => {
  it("fixture: the bonus verb's IPA is not used to check the taught noun's phoneme_intro", () => {
    const cat = { ...vocabItem({ id: "v-cat", word: "cat", th: "แมว" }), ipa: { us: "/kæt/", uk: "/kæt/" } };
    const intro: Exercise = { id: exId(1, "pron", 1), type: "phoneme_intro", instruction: { th: "ฟังเสียง /æ/" }, phoneme: "ae", ipa: "/æ/", tipTh: "เสียงสั้น", examples: ["cat"] } as Exercise;
    const course = data([lessonFile(1, ["v-cat"], [intro])], [vocabFile([cat])]);
    const bonusCat: VocabItem = { ...vocabItem({ id: "v-cat-verb", word: "Cat", pos: "verb", th: "แมวทำ", forms: { past: "catted" } }), ipa: { us: "/kɔːt/", uk: "/kɔːt/" } };
    const before = checkContentRules(course);
    const after = checkContentRules(withBonus(course, [bonusCat]));
    expect(courseOnly(after)).toEqual(courseOnly(before));
    expect(before).toEqual([]);
  });

  it("real content: bonus entries for headwords the course teaches leave every course result as it was", { timeout: 180_000 }, () => {
    const real = readContent(path.resolve(import.meta.dirname, "../../../../content"));
    const bank = new Map(real.vocab.flatMap((f) => f.items).map((v) => [v.id, v]));
    // taught words whose other part of speech is in the missing Oxford rows, with IPA and forms that differ on purpose
    const other = (id: string, pos: string, ipa: string, forms?: Record<string, string>): VocabItem => {
      const base = bank.get(id);
      if (!base) throw new Error(`${id} is not in the bank`);
      return { ...vocabItem({ id: `${id}-${pos.replace(/\s+/g, "-")}`, word: base.word, pos, th: `ความหมายอื่นของ${id}`, examples: ["I like it."], ...(forms ? { forms } : {}) }), ipa: { us: ipa, uk: ipa } };
    };
    const extra = [
      other("v-address", "verb", "/əˈdres/", { past: "addressed" }),
      other("v-like", "preposition", "/lɪk/"),
      other("v-kind", "noun", "/kɪnd/", { plural: "kinds" }),
      other("v-cat", "verb", "/kɔːt/", { past: "catted" }),
      other("v-ring", "adjective", "/rɪŋ/"),
      other("v-home", "adjective", "/hoʊm/"),
    ];
    const before = [...checkContent(real), ...checkContentRules(real)];
    const changed = withBonus(real, extra);
    const after = [...checkContent(changed), ...checkContentRules(changed)];
    expect(courseOnly(after)).toEqual(courseOnly(before));
  });

  it("a bonus entry for a function word or a multi-word headword does not make an allowlist word look 'covered'", () => {
    const real = readContent(path.resolve(import.meta.dirname, "../../../../content"));
    const extra = [
      { ...vocabItem({ id: "v-the", word: "the", pos: "definite article", th: "คำนำหน้านามเฉพาะ" }) },
      { ...vocabItem({ id: "v-next-to", word: "next to", pos: "preposition", th: "ข้าง ๆ" }) },
    ];
    const ctx = buildContext(withBonus(real, extra));
    const covered = (w: string) => [...ctx.bank.values()].some(({ item }) => surfaceForms(item).has(w));
    expect(covered("the")).toBe(false);
    expect(covered("next")).toBe(buildContextCovered(real, "next"));
    expect(ctx.bonus.has("v-the")).toBe(true);
  });
});

function buildContextCovered(d: ContentData, w: string): boolean {
  return [...buildContext(d).bank.values()].some(({ item }) => surfaceForms(item).has(w));
}
