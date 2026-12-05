// Rules for the week-49 structures of phase 4 (have / get something done 337, be / get used to 338; the structures themselves are grammar-not-yet gates).
// Read in every learner-facing English text and accepted answer; grammar cards are skipped (they show the wrong form on purpose).
//  "be-used-to-form"  (ERROR) be / get used to + a base verb ("I am used to live here", "You will get used to play here"): be used to takes a noun
//                             or verb-ing ("I am used to living here"). Read after a person subject + be (I am, Are you, Emma is) and after get / got /
//                             getting; the passive "This knife is used to cut bread" (a thing as the subject) and a verb that is also a noun of the
//                             bank ("I am used to work": work is a noun) are not read.
//  "used-to-ing"      (ERROR) used to / use to + verb-ing without be / get before it ("I used to living in Chiang Mai"): the past habit takes the base
//                             verb ("I used to live"), the normal thing takes be used to + -ing ("I am used to living").
//  "causative-accept" (ERROR) a translate_th_en accept with have + something + past participle must also accept get, and the other way round, in the
//                             same tense (had my hair cut <-> got my hair cut; is having <-> is getting; should have <-> should get). The present
//                             perfect (I've had my hair cut) is not asked for a get form: I've got reads as have got (= own).
// (Not rules, a matter of meaning the validator cannot see: "I cut my hair at the hairdresser's" is fine English; "I had cut my hair" for the
// hairdresser's work is a past perfect with the wrong meaning. Both are for the writer and the reviewer.)
import { canonicalAnswer, PARTICIPLES } from "@/lib/answers/equivalents";
import { normalizeAnswer } from "@/lib/answers/normalize";
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish, expandIsBeforeUsed, hasCausative } from "./grammar-not-yet";
import { surfaceForms, tokenize } from "./lexicon";

export const BE_USED_TO_FORM_RULE = "be-used-to-form";
export const USED_TO_ING_RULE = "used-to-ing";
export const CAUSATIVE_ACCEPT_RULE = "causative-accept";

const NAMES = PROPER_NAMES.map((n) => n.toLowerCase());

function sentences(ctx: RuleContext, read: (file: string, id: string, where: string, raw: string) => void) {
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          if (f.drill || f.bilingual) continue;
          for (const raw of f.text.split(/(?<=[.!?])\s+|\n+/)) if (raw.trim()) read(file, ex.id, f.field, raw.trim());
        }
      }
    }
  }
}

function verbWords(ctx: RuleContext) {
  const bases = new Set<string>(), ing = new Set<string>(), nouns = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos === "noun") for (const f of surfaceForms(item)) nouns.add(f);
    if (item.pos !== "verb") continue;
    const base = item.word.toLowerCase().split(/\s+/)[0];
    bases.add(base);
    for (const f of surfaceForms(item)) if (/ing$/.test(f) && f !== base) ing.add(f);
  }
  return { bases, ing, nouns };
}

const BE = new Set(["am", "is", "are", "was", "were", "be", "been", "being"]);
const GET = new Set(["get", "gets", "got", "getting", "gotten"]);
const PERSON = new Set(["i", "you", "he", "she", "we", "they", ...NAMES]);
const ADVERBS = new Set(["not", "never", "really", "quite", "already", "still", "now", "completely", "slowly", "so", "very", "just"]);

/** What comes before "used to" at index i: "be" (a person subject + be, or be + a person in a question), "get", "thing-be" (a thing + be: a passive), or "none". */
function leadOf(t: string[], i: number): "be" | "get" | "thing-be" | "none" {
  let k = i - 1;
  while (k >= 0 && ADVERBS.has(t[k])) k--;
  if (GET.has(t[k] ?? "")) return "get";
  if (PERSON.has(t[k] ?? "") && BE.has(t[k - 1] ?? "")) return "be"; // Are you used to ...?
  if (BE.has(t[k] ?? "")) {
    let s = k - 1;
    while (s >= 0 && (ADVERBS.has(t[s]) || ["will", "would", "can", "could", "should", "must", "might", "may", "to"].includes(t[s]))) s--;
    return PERSON.has(t[s] ?? "") ? "be" : "thing-be";
  }
  return "none";
}

export function checkBeUsedToForm(ctx: RuleContext): Problem[] {
  const { bases, nouns } = verbWords(ctx);
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw) => {
    const t = tokenize(expandIsBeforeUsed(raw));
    for (let i = 0; i < t.length - 2; i++) {
      if (t[i] !== "used" || t[i + 1] !== "to") continue;
      const next = t[i + 2];
      if (!bases.has(next) || nouns.has(next)) continue;
      const lead = leadOf(t, i);
      if (lead !== "be" && lead !== "get") continue;
      problems.push({ rule: BE_USED_TO_FORM_RULE, file, id, message: `${where} "${raw}": after be / get used to comes a noun or verb-ing, not a base verb ("used to ${next}"). Something normal now: be / get used to + -ing ("I'm used to living here"); a past habit: used to + base verb without be ("I used to live here").` });
      return;
    }
  });
  return problems;
}

export function checkUsedToIng(ctx: RuleContext): Problem[] {
  const { ing, nouns } = verbWords(ctx);
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw) => {
    const t = tokenize(expandIsBeforeUsed(raw));
    for (let i = 0; i < t.length - 2; i++) {
      if ((t[i] !== "used" && t[i] !== "use") || t[i + 1] !== "to") continue;
      const next = t[i + 2];
      if (!ing.has(next) || nouns.has(next)) continue;
      if (leadOf(t, i) !== "none") continue; // be / get used to + -ing is right
      problems.push({ rule: USED_TO_ING_RULE, file, id, message: `${where} "${raw}": used to + "${next}" mixes two structures. A past habit is used to + base verb ("I used to live in Chiang Mai"); something normal now is be / get used to + -ing ("I am used to living here").` });
      return;
    }
  });
  return problems;
}

const SWAP: Readonly<Record<string, string>> = { have: "get", has: "gets", had: "got", having: "getting", get: "have", gets: "has", got: "had", getting: "having" };
const NP = new Set(["my", "your", "his", "her", "our", "their", "its", "the", "a", "an", "this", "that", "these", "those", "some", "all", "it", "them", ...NAMES]);
const PERFECT_AUX = new Set(["have", "has", "had", "'ve", "'s", "'d"]);

/** The get form of an accepted have + something + participle answer, or the have form of a get answer (same tense); none for the present perfect. */
export function causativeVariants(sentence: string): string[] {
  const participles = new Set<string>([...PARTICIPLES]);
  const words = sentence.split(" ");
  const lower = words.map((w) => w.toLowerCase().replace(/[^a-z']/g, ""));
  if (!hasCausative(sentence.toLowerCase().replace(/[’]/g, "'"), new Set([...participles, ...lower.filter((w) => /ed$/.test(w))]))) return [];
  for (let i = 0; i < lower.length; i++) {
    const w = lower[i];
    if (!SWAP[w] || !NP.has(lower[i + 1] ?? "")) continue;
    // Have you had ...? / I've had ...: the present perfect has no clean get form
    if ((w === "had" || w === "got") && (PERFECT_AUX.has(lower[i - 1] ?? "") || /'ve$/.test(lower[i - 1] ?? "") || PERFECT_AUX.has(lower[i - 2] ?? "") && PERSON.has(lower[i - 1] ?? ""))) return [];
    const swapped = /^[A-Z]/.test(words[i]) ? SWAP[w][0].toUpperCase() + SWAP[w].slice(1) : SWAP[w];
    return [[...words.slice(0, i), words[i].replace(/^[A-Za-z]+/, swapped), ...words.slice(i + 1)].join(" ")];
  }
  return [];
}

const norm = (s: string) => canonicalAnswer(normalizeAnswer(s));

export function checkCausativeAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const accepted = new Set(ex.accept.map(norm));
        const missing: string[] = [];
        for (const a of ex.accept) for (const v of causativeVariants(a)) if (!accepted.has(norm(v)) && !missing.some((m) => norm(m) === norm(v))) missing.push(v);
        if (missing.length) problems.push({ rule: CAUSATIVE_ACCEPT_RULE, file, id: ex.id, message: `accept has have + something + past participle but not the get form (or the other way round): add ${missing.map((m) => `"${m}"`).join(", ")}. Both are right for something another person does for you; the grader does not swap them.` });
      }
    }
  }
  return problems;
}
