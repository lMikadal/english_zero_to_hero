// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkPhonemeIntroExamples } from "./phoneme-intro-examples";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const w = (word: string, us: string, uk = us) => ({ ...vocabItem({ id: `v-${word.replace(/ /g, "-")}`, word }), ipa: { us, uk } });
const bank = [
  w("magic", "/ˈmædʒɪk/"), w("legend", "/ˈledʒənd/"), w("character", "/ˈkærəktər/", "/ˈkærəktə/"), w("village", "/ˈvɪlɪdʒ/"), w("yet", "/jet/"), w("just", "/dʒʌst/"),
  w("think", "/θɪŋk/"), w("this", "/ðɪs/"), w("hot", "/hɑːt/", "/hɒt/"), w("go", "/ɡoʊ/", "/ɡəʊ/"), w("post office", "/ˈpoʊst ˌɑːfɪs/", "/ˈpəʊst ˌɒfɪs/"), w("was", "/wəz/"), w("cook", "/kʊk/"),
];
const intro = (ipa: string, examples: string[], tipTh = "ฟังเสียงนี้"): Exercise => ({ id: exId(178, "pron"), type: "phoneme_intro", instruction, phoneme: "x", ipa, tipTh, examples });
const run = (ex: Exercise) => checkPhonemeIntroExamples(buildContext(data([lessonFile(178, [], [ex])], [vocabFile(bank)])));

describe("phoneme-intro-examples (error): an example word of a phoneme_intro must contain the sound the intro names", () => {
  it("flags 'character' under /dʒ/ (PR #91 review, d178-pron-01)", () => {
    const out = run(intro("/dʒ/", ["magic", "legend", "character"]));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "phoneme-intro-examples", file: "content/lessons/day-178.json", id: "d178-pron-01" });
    expect(out[0].severity).toBeUndefined();
    expect(out[0].message).toContain('"character"');
    expect(out[0].message).toContain("/dʒ/");
  });
  it("is quiet when every example has the sound, in either accent, with a capital or with the ASCII g", () => {
    expect(run(intro("/dʒ/", ["magic", "Legend", "village"]))).toEqual([]);
    expect(run(intro("/ɒ/", ["hot"]))).toEqual([]); // UK only
    expect(run(intro("/g/", ["go"]))).toEqual([]);
  });
  it("an intro that names two sounds accepts either", () => {
    expect(run(intro("/θ/ /ð/", ["think", "this"]))).toEqual([]);
    expect(run(intro("/θ/ /ð/", ["think", "magic"]))).toHaveLength(1);
  });
  it("skips what it cannot judge: a word with no bank entry, and an intro whose ipa is a whole word, a cluster or no symbol", () => {
    expect(run(intro("/dʒ/", ["magic", "jumped", "to jump"]))).toEqual([]);
    expect(run(intro("/wəz/", ["was", "cook"]))).toEqual([]);
    expect(run(intro("/ˈæm/", ["cook"]))).toEqual([]);
    expect(run(intro("intonation", ["cook"]))).toEqual([]);
  });
  it("a phrase that is a bank entry is judged", () => {
    expect(run(intro("/dʒ/", ["post office"]))).toHaveLength(1);
  });
  it("skips a contrast word that the tip itself names ('just /dʒ/ ต่างจาก yet /j/')", () => {
    expect(run(intro("/dʒ/", ["just", "yet"], "just /dʒʌst/ ต่างจาก yet /jet/ ที่เป็น /j/"))).toEqual([]);
    expect(run(intro("/dʒ/", ["just", "yet", "character"], "just /dʒʌst/ ต่างจาก yet /jet/ ที่เป็น /j/"))).toHaveLength(1);
    expect(run(intro("/dʒ/", ["yet"], "yesterday ไม่ใช่คำนี้"))).toHaveLength(1); // "yet" is not inside "yesterday", and a longer word is not a mention
  });
});
