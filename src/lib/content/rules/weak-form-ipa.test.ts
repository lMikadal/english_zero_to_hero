// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkWeakFormIpa, WEAK_FORMS } from "./weak-form-ipa";
import { data, exId, lessonFile, vocabFile, vocabItem } from "./test-support";

const rep = (th: string, text: string, ipa: string): Exercise => ({ id: exId(86, "pron", 2), type: "repeat_after_me", instruction: { th }, text, ipa }) as Exercise;
const run = (ex: Exercise) => checkWeakFormIpa(buildContext(data([lessonFile(86, [], [ex])], [vocabFile([vocabItem({ id: "v-cat" })])])));

describe("weak-form-ipa (error): an instruction that says a word is weak needs the weak form in the IPA", () => {
  it("flags can / was / were / are said to be weak (เบา, ไม่เน้น) while the IPA has the strong form", () => {
    for (const [th, text, ipa] of [
      ["ฟังแล้วพูดตาม can ไม่เน้นในประโยคถาม", "Can I have the menu, please?", "/kæn aɪ hæv ðə ˈmenju pliːz/"],
      ["ฟังแล้วพูดตาม was ออกเสียงเบา", "I was at home.", "/aɪ wɑːz ət hoʊm/"],
      ["ฟังแล้วพูดตาม were ออกเสียงเบา (/wər/)", "They were here.", "/ðeɪ wɜːr hɪr/"],
      ["are ออกเสียงเบามาก", "What are you doing?", "/wʌt ɑːr ju ˈduːɪŋ/"],
      ["ฟังแล้วพูดตาม will ออกเสียงเบา (/wəl/)", "I will help.", "/aɪ wɪl help/"],
      ["ฟังแล้วพูดตาม must ออกเสียงเบา (/məst/)", "You must stop.", "/ju mʌst stɑːp/"],
    ] as const) {
      const out = run(rep(th, text, ipa));
      expect(out, text).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "weak-form-ipa" });
    }
  });
  it("tə directly before a vowel-initial word is an error (it is /tu/ there)", () => {
    for (const ipa of ["/aɪ æm ˈɡoʊɪŋ tə iːt/", "/ər ju ˈɡoʊɪŋ tə ɪnˈvaɪt næn/", "/ʃi wɑːnts tə ˈɑːnsər/", "/aɪ wɑːnt tə ɚˈraɪv/", "/aɪ wɑːnt tə ɝn/"]) {
      const out = run(rep("ฟังแล้วพูดตาม", "I am going to eat.", ipa));
      expect(out, ipa).toHaveLength(1);
      expect(out[0].message).toContain("/tu/");
    }
    for (const ipa of ["/aɪ æm ˈɡoʊɪŋ tu iːt/", "/aɪ æm ˈɡoʊɪŋ tə swɪm/", "/ʃi wɑːnts tə ˈvɪzɪt næn/"]) expect(run(rep("ฟังแล้วพูดตาม", "I am going to eat.", ipa)), ipa).toEqual([]);
  });
  it("is quiet with the weak form in the IPA, or when the instruction does not call the word weak", () => {
    expect(run(rep("ฟังแล้วพูดตาม can ไม่เน้นในประโยคถาม", "Can I have the menu?", "/kən aɪ hæv ðə ˈmenju/"))).toEqual([]);
    // "เบา ๆ" also means "lightly": it is only a weak cue when it follows the named word
    expect(run(rep("ฟังแล้วพูดตาม was แตะลิ้นเบา ๆ ที่ฟัน", "I was at home.", "/aɪ wɑːz ət hoʊm/"))).toEqual([]);
    expect(run(rep("ฟังแล้วพูดตาม can ในประโยคถามเบา ๆ", "Can I go?", "/kæn aɪ ɡoʊ/"))).toEqual([]);
    expect(run(rep("ฟังแล้วพูดตาม will ออกเสียงเบา (/wəl/)", "I will help.", "/aɪ wəl help/"))).toEqual([]);
    expect(run(rep("ฟังแล้วพูดตาม was ออกเสียงเบา (/wəz/)", "I was at home.", "/aɪ wəz ət hoʊm/"))).toEqual([]);
    expect(run(rep("ฟังแล้วพูดตาม can't ออกเสียงเต็มและเน้นหนัก", "I can't swim.", "/aɪ kænt swɪm/"))).toEqual([]);
    expect(run(rep("ฟังแล้วพูดตาม", "Can I have it?", "/kæn aɪ hæv ɪt/"))).toEqual([]);
  });
});

describe("weak-form-ipa: a strong can / to inside the sentence is wrong when the instruction says weak", () => {
  it("flags /kæn/, /tuː/ and /wɪl/ that are not sentence-final", () => {
    for (const [th, text, ipa] of [
      ["ฟังแล้วพูดตาม can ออกเสียงเบา", "I can swim and you can run.", "/aɪ kən swɪm ænd ju kæn rʌn/"],
      ["ฟังแล้วพูดตาม to ออกเสียงเบา", "I want to go and to eat.", "/aɪ wɑːnt tə ɡoʊ ænd tuː go/"],
      ["ฟังแล้วพูดตาม will ออกเสียงเบา (/wəl/)", "I will go and he will stay.", "/aɪ wəl ɡoʊ ænd hi wɪl steɪ/"],
    ] as const) {
      const out = run(rep(th, text, ipa));
      expect(out, text).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "weak-form-ipa" });
    }
  });
  it("is quiet for a sentence-final strong form, a /tu/ before a vowel and correct weak forms", () => {
    expect(run(rep("ฟังแล้วพูดตาม can ออกเสียงเบา", "I can swim and yes, I can.", "/aɪ kən swɪm ænd jes aɪ kæn/"))).toEqual([]);
    expect(run(rep("ฟังแล้วพูดตาม to ออกเสียงเบา", "I want to go.", "/aɪ wɑːnt tə ɡoʊ/"))).toEqual([]);
    expect(run(rep("ฟังแล้วพูดตาม to ออกเสียงเบา", "I want to go and to eat.", "/aɪ wɑːnt tə ɡoʊ ænd tu iːt/"))).toEqual([]);
  });
});

describe("weak-form-ipa: must /məst/", () => {
  it("is in the table and a weak must needs /məst/", () => {
    expect(WEAK_FORMS.must).toEqual(["məst"]);
    expect(run(rep("ฟังแล้วพูดตาม must ออกเสียงเบา (/məst/)", "You must stop.", "/ju məst stɑːp/"))).toEqual([]);
  });
  it("flags a strong /mʌst/ inside the sentence, not a sentence-final one", () => {
    expect(run(rep("ฟังแล้วพูดตาม must ออกเสียงเบา", "You must stop and you must go.", "/ju məst stɑːp ænd ju mʌst ɡoʊ/"))).toHaveLength(1);
    expect(run(rep("ฟังแล้วพูดตาม must ออกเสียงเบา", "You must stop.", "/ju məst stɑːp/"))).toEqual([]);
  });
});

describe("weak-form-ipa: too / two (/tuː/) are not a strong 'to'", () => {
  it("is quiet when the strong /tuː/ belongs to too or two", () => {
    expect(run(rep("ฟังแล้วพูดตาม to ออกเสียงเบา", "I want to buy two books.", "/aɪ wɑːnt tə baɪ tuː bʊks/"))).toEqual([]);
    expect(run(rep("ฟังแล้วพูดตาม to ออกเสียงเบา", "I want to go too, Leo.", "/aɪ wɑːnt tə ɡoʊ tuː ˈliːoʊ/"))).toEqual([]);
  });
  it("still flags a strong to that is the word to", () => {
    expect(run(rep("ฟังแล้วพูดตาม to ออกเสียงเบา", "I want to go and to eat.", "/aɪ wɑːnt tə ɡoʊ ænd tuː go/"))).toHaveLength(1);
    expect(run(rep("ฟังแล้วพูดตาม to ออกเสียงเบา", "I want to go to Leo.", "/aɪ wɑːnt tə ɡoʊ tuː ˈliːoʊ/"))).toHaveLength(1);
  });
});

describe("weak-form-ipa: had /həd/ (the past perfect, week 40)", () => {
  it("is in the table and a weak had needs /həd/ (or /əd/)", () => {
    expect(WEAK_FORMS.had).toEqual(["həd", "əd"]);
    expect(run(rep("ฟังแล้วพูดตาม had ออกเสียงเบา", "The bus had left.", "/ðə bʌs hæd left/"))).toHaveLength(1);
    expect(run(rep("ฟังแล้วพูดตาม had ออกเสียงเบา", "The bus had left.", "/ðə bʌs həd left/"))).toEqual([]);
  });
});

describe("weak-form-ipa: been /bɪn/ (week 41) and that /ðət/ (week 42)", () => {
  it("are in the table: a weak been needs /bɪn/ and a weak that needs /ðət/", () => {
    expect(WEAK_FORMS.been).toEqual(["bɪn"]);
    expect(WEAK_FORMS.that).toEqual(["ðət"]);
    expect(run(rep("ฟังแล้วพูดตาม been ออกเสียงเบา", "I have been learning.", "/aɪ həv biːn ˈlɜːrnɪŋ/"))).toHaveLength(1);
    expect(run(rep("ฟังแล้วพูดตาม been ออกเสียงเบา", "I have been learning.", "/aɪ həv bɪn ˈlɜːrnɪŋ/"))).toEqual([]);
    expect(run(rep("ฟังแล้วพูดตาม that ออกเสียงเบา", "He said that he was tired.", "/hi sed ðæt hi wəz ˈtaɪərd/"))).toHaveLength(1);
    expect(run(rep("ฟังแล้วพูดตาม that ออกเสียงเบา", "He said that he was tired.", "/hi sed ðət hi wəz ˈtaɪərd/"))).toEqual([]);
  });
});

describe("weak-form-ipa: have /əv/ in would have (week 46)", () => {
  it("is in the table: a weak have needs /əv/ (or /həv/)", () => {
    expect(WEAK_FORMS.have).toEqual(["əv", "həv"]);
    expect(run(rep("ฟังแล้วพูดตาม have ออกเสียงเบา", "I would have come.", "/aɪ wʊd hæv kʌm/"))).toHaveLength(1);
    expect(run(rep("ฟังแล้วพูดตาม have ออกเสียงเบา", "I would have come.", "/aɪ ˈwʊdəv kʌm/"))).toEqual([]);
  });
});

describe("weak-form-ipa: shall /ʃəl/ (week 50)", () => {
  it("is in the table: a weak shall needs /ʃəl/", () => {
    expect(WEAK_FORMS.shall).toEqual(["ʃəl"]);
    expect(run(rep("ฟังแล้วพูดตาม shall ออกเสียงเบา", "Shall we start?", "/ʃæl wi stɑːrt/"))).toHaveLength(1);
    expect(run(rep("ฟังแล้วพูดตาม shall ออกเสียงเบา", "Shall we start?", "/ʃəl wi stɑːrt/"))).toEqual([]);
  });
});
