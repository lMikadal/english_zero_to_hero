// Rule "weak-form-ipa" (ERROR): an instruction that calls a word weak (เบา, ไม่เน้น, อ่อน, weak) while the item's IPA shows the strong form teaches the opposite of what
// it says (d086-pron-02: "can ... not stressed" with /kæn/). A small table of the weak forms taught so far: can /kən/, was /wəz/, were /wər/ or /wə/,
// are /ər/ or /ə/, to /tə/, will /wəl/, must /məst/, had /həd/ or /əd/ (the past perfect, week 40), been /bɪn/ (week 41), that /ðət/ (week 42), shall /ʃəl/ (week 50), have /əv/ in would have (week 46). Read in repeat_after_me (text + ipa) when the Thai instruction names the word in Latin letters.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const WEAK_FORM_IPA_RULE = "weak-form-ipa";
export const WEAK_FORMS: Readonly<Record<string, readonly string[]>> = { can: ["kən"], will: ["wəl"], must: ["məst"], was: ["wəz"], were: ["wər", "wə"], are: ["ər", "ə"], to: ["tə"], had: ["həd", "əd"], been: ["bɪn"], that: ["ðət"], shall: ["ʃəl"], have: ["əv", "həv"] };

/** The strong spellings of the words whose weak form is checked inside a sentence. */
const STRONG_FORMS: Readonly<Record<string, readonly string[]>> = { can: ["kæn"], to: ["tuː", "tu"], will: ["wɪl"], must: ["mʌst"] };

export function checkWeakFormIpa(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "repeat_after_me" || !ex.ipa) continue;
        // /tə/ before a vowel is /tu/ ("going to eat"): a vowel-initial word right after tə
        const words = ex.ipa.replace(/[\/]/g, "").split(/\s+/).filter(Boolean);
        const before = words.findIndex((w, i) => w === "tə" && /^[ˈˌ]?[aeiouæɑɒɔəɜɪʊʌɛɐɚɝ]/.test(words[i + 1] ?? ""));
        if (before >= 0) problems.push({ rule: WEAK_FORM_IPA_RULE, file, id: ex.id, message: `the IPA ${ex.ipa} has "tə" before the vowel-initial "${words[before + 1]}": to is /tu/ before a vowel (going to eat = /tu iːt/). Write /tu/.` });
        for (const [word, forms] of Object.entries(WEAK_FORMS)) {
          // the weak cue must follow the named word ("can ไม่เน้น", "was ออกเสียงเบา"): "เบา ๆ" elsewhere means "lightly"
          const named = new RegExp(String.raw`(^|[^A-Za-z'])${word}(?![A-Za-z'])\s*(?:ออกเสียง)?\s*(?:เบา|ไม่เน้น|อ่อน|weak)`, "i").test(ex.instruction.th.replace(/can't|can’t/gi, ""));
          const inText = new RegExp(String.raw`\b${word}\b(?!['’]t)`, "i").test(ex.text);
          if (named && inText && STRONG_FORMS[word] && forms.some((f) => ex.ipa!.includes(f))) {
            // a strong form inside the sentence contradicts "weak"; the last word may be strong ("Yes, I can.")
            const textWords = ex.text.toLowerCase().replace(/[’‘ʼ´`]/g, "'").match(/[a-z]+(?:'[a-z]+)*/g) ?? [];
            // the IPA token and the text word at the same position must be the named word: /tuː/ of "too" / "two" is not a strong "to"
            const isNamed = (i: number) => textWords.length !== words.length || textWords[i] === word;
            const strongAt = words.findIndex((w, i) => i < words.length - 1 && isNamed(i) && STRONG_FORMS[word]!.includes(w.replace(/^[ˈˌ]/, "")) && !(word === "to" && /^[ˈˌ]?[aeiouæɑɒɔəɜɪʊʌɛɐɚɝ]/.test(words[i + 1] ?? "")));
            if (strongAt >= 0) problems.push({ rule: WEAK_FORM_IPA_RULE, file, id: ex.id, message: `the instruction calls "${word}" weak but the IPA ${ex.ipa} has the strong /${words[strongAt]}/ inside the sentence. Use the weak form (${forms.map((f) => `/${f}/`).join(" or ")}); only a sentence-final "${word}" (Yes, I can.) or "to" before a vowel is strong.` });
          }
          if (!named || !inText || forms.some((f) => ex.ipa!.includes(f))) continue;
          problems.push({ rule: WEAK_FORM_IPA_RULE, file, id: ex.id, message: `the instruction calls "${word}" weak (เบา / ไม่เน้น) but the IPA ${ex.ipa} has no weak form (${forms.map((f) => `/${f}/`).join(" or ")}). Write the weak form in the IPA or change the instruction.` });
        }
      }
    }
  }
  return problems;
}
