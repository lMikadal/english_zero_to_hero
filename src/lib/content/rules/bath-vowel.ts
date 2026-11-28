// Rule "bath-vowel" (ERROR): in British English the vowel of the BATH words is /ɑː/ (last /lɑːst/, ask /ɑːsk/, dance /dɑːns/),
// American English has /æ/. A UK transcription with /æ/ in one of these words teaches a wrong British form. A small explicit list
// (a stemmer would also catch cat and man, which keep /æ/ in both accents).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const BATH_VOWEL_RULE = "bath-vowel";
export const BATH_WORDS: readonly string[] = ["last", "class", "glass", "grass", "pass", "past", "bath", "path", "ask", "answer", "after", "afternoon", "dance", "chance", "plant", "half", "laugh", "aunt", "fast", "castle", "master", "basket", "France", "example", "can't"];

export function checkBathVowel(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, item } of ctx.bank.values()) {
    const word = item.word.toLowerCase();
    if (!BATH_WORDS.includes(word) || !item.ipa.uk || !item.ipa.uk.includes("æ")) continue;
    problems.push({ rule: BATH_VOWEL_RULE, file, id: item.id, message: `"${item.word}" has UK IPA ${item.ipa.uk}: British English says /ɑː/ in this word (the US form keeps /æ/). Write the UK form with /ɑː/ (for example last: US /læst/, UK /lɑːst/).` });
  }
  return problems;
}
