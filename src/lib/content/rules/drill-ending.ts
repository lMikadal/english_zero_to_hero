// Ending files of rule phoneme-drill (a sequence with a vowel: /ɪz/ of watches, /ɪd/ of wanted; docs/CONTENT_SCHEMA.md
// "ไฟล์ที่เสียงเป็นลำดับ"). The sounds alone cannot tell the ending from the same sounds at the end of a plain word (his, kid,
// rapid), so an ending is the sounds AND the spelling of a word + the ending:
// - stemsOf: the spellings a word can come from: -s, -es (and e + s: dances), -ed (and e + d: decided), y -> ies / ied, a doubled
//   consonant (quizzes, admitted);
// - endingStatus: "ending" when one entry of the word is, in the US AND the UK IPA, one entry of such a stem + the ending (one
//   accent's symbol each); "fake" when the word ends in the ending's sounds without that (his, kid, rapid); otherwise "none";
// - spellingRelated: a pair of an ending file is a stem and stem + ending, or two inflections of one stem (watches - watched).
import { sounds } from "./minimal-pair-accents";
import { ipaTokens } from "./pronunciation";
import { severalWords, type DrillSound, type Ipa } from "./drill-sound";

export type EndingStatus = "ending" | "fake" | "none";

/** The spellings `word` may be an inflection of (lower case; a guess list, checked against the bank by the caller). */
export function stemsOf(word: string): string[] {
  const w = word.toLowerCase();
  const out: string[] = [];
  if (w.endsWith("ies") || w.endsWith("ied")) out.push(`${w.slice(0, -3)}y`);
  if (w.endsWith("es") || w.endsWith("ed")) {
    out.push(w.slice(0, -2), w.slice(0, -1));
    if (w.length > 4 && w[w.length - 3] === w[w.length - 4]) out.push(w.slice(0, -3));
  } else if (w.endsWith("s") && !w.endsWith("ss")) out.push(w.slice(0, -1));
  return [...new Set(out)].filter((s) => s.length > 0);
}

const same = (x: string[], y: string[]) => x.length === y.length && x.every((t, i) => t === y[i]);
const endsWith = (ipa: string, seq: string[]) => {
  if (severalWords(ipa)) return false;
  const s = sounds(ipa);
  // >=: a word that is nothing but the ending's sounds ("is" /ɪz/) is the target sound itself, never a neutral word
  return s.length >= seq.length && same(s.slice(s.length - seq.length), seq);
};

export function endingStatus(word: string, sound: DrillSound, ipaOf: (w: string) => Ipa[] | null): EndingStatus {
  const entries = ipaOf(word) ?? [];
  for (const t of sound.targets) {
    const us = ipaTokens(t.us);
    const uk = ipaTokens(t.uk);
    for (const stem of stemsOf(word)) {
      for (const s of ipaOf(stem) ?? []) {
        if (severalWords(s.us) || severalWords(s.uk)) continue;
        if (entries.some((e) => same(sounds(e.us), [...sounds(s.us), ...us]) && same(sounds(e.uk), [...sounds(s.uk), ...uk]))) return "ending";
      }
    }
  }
  return entries.some((e) => sound.targets.some((t) => endsWith(e.us, ipaTokens(t.us)) || endsWith(e.uk, ipaTokens(t.uk)))) ? "fake" : "none";
}

/** A pair of an ending file by spelling: one word is a stem of the other, or both come from one stem (watches - watched). */
export function spellingRelated(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  const sx = stemsOf(x);
  const sy = stemsOf(y);
  return sx.includes(y) || sy.includes(x) || sx.some((s) => sy.includes(s));
}

export const fakeEndingMessage = (word: string, sym: string): string =>
  `"${word}" ends in /${sym}/ but is not a word + the ending (no stem of it in the bank or the glossary, spelled + -s, -es, -d or -ed, sounds like it without /${sym}/; like his, kid or rapid): in this file it is neither a fair answer nor a fair distractor. Use another word.`;
