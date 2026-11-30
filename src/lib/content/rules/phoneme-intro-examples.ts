// Rule "phoneme-intro-examples" (ERROR): the example words of a phoneme_intro are shown and voiced as examples of the sound its
// `ipa` names, so each one must contain that sound. Incident (PR #91): "character" /ˈkærəktər/ listed under /dʒ/.
// Judged only where a machine can know:
//  - the intro's `ipa` names single phonemes ("/dʒ/", "/θ/ /ð/"); an example passes when it has ANY of them, in the US or the UK
//    bank IPA. An `ipa` that is a whole word, a weak form, a cluster or a stress mark ("/wəz/", "/ɪŋ/", "/st/", "/ˈ/", "intonation")
//    is skipped: there the examples are the day's words and other rules read them (pronunciation, stress-claims, weak-form-ipa).
//  - the example is a bank entry (a word or a phrase, exact spelling, any case). An inflected form or a phrase without an entry
//    ("jumped", "to swim") is skipped: its IPA is not known.
//  - the tip does not name the word: a word the tip itself discusses is a deliberate contrast ("just /dʒʌst/ ต่างจาก yet /jet/").
// Fix: replace the example by a taught word that has the sound, or name the contrast in tipTh.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { ipaContains, ipaTokens, namedIpaSymbols } from "./pronunciation";

export const PHONEME_INTRO_EXAMPLES_RULE = "phoneme-intro-examples";

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const namesWord = (tip: string, word: string) => new RegExp(`(?<![A-Za-z])${escapeRegExp(word)}(?![A-Za-z])`, "i").test(tip);

export function checkPhonemeIntroExamples(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const bankIpa = new Map<string, string>();
  for (const { item } of ctx.bank.values()) bankIpa.set(item.word.toLowerCase(), `${bankIpa.get(item.word.toLowerCase()) ?? ""} ${item.ipa.us} ${item.ipa.uk}`);
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "phoneme_intro") continue;
        const sounds = namedIpaSymbols(ex.ipa);
        if (sounds.length === 0 || !sounds.every((s) => ipaTokens(s).length === 1)) continue;
        ex.examples.forEach((word, n) => {
          const ipa = bankIpa.get(word.trim().toLowerCase());
          if (!ipa || namesWord(ex.tipTh, word.trim()) || sounds.some((s) => ipaContains(ipa, s))) return;
          problems.push({
            rule: PHONEME_INTRO_EXAMPLES_RULE, file, id: ex.id,
            message: `examples[${n}] "${word}" is listed as an example of ${sounds.map((s) => `/${s}/`).join(" or ")}, but its bank IPA (${ipa.trim()}) has no such sound. Replace it by a taught word that has the sound, or name the word in tipTh if it is a deliberate contrast.`,
          });
        });
      }
    }
  }
  return problems;
}
