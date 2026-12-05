// Rules for It is + adjective + to (phase 4 week 45, day 310; the structure itself is the grammar-not-yet gate "it-adj-to").
//  "it-adj-to-form"   (ERROR) It is + an adjective of the bank (+ for + someone) + a bare verb with no to ("It is easy learn English",
//                             "It is difficult for me speak English"), and a sentence that drops its It ("Is important to save water."):
//                             Thai has no dummy subject (สำคัญที่จะ ...). "It is important for to ..." is the rule for-to (one report, not two).
//  "it-adj-to-accept" (ERROR) a translate_th_en accept "It is + adjective (+ for someone) + to + verb ..." must also accept the verb-ing subject
//                             "Verb-ing ... is + adjective (+ for someone)", and the other way round: both are right for การ ... เป็นเรื่อง ...
//                             and for มัน ... ที่จะ ..., and the grader does not rebuild the sentence.
// Grammar cards are not read (they show the wrong form on purpose).
import { canonicalAnswer } from "@/lib/answers/equivalents";
import { normalizeAnswer } from "@/lib/answers/normalize";
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";
import { BARE_NOUN_VERBS } from "./infinitive-form";
import { surfaceForms } from "./lexicon";

export const IT_ADJ_TO_FORM_RULE = "it-adj-to-form";
export const IT_ADJ_TO_ACCEPT_RULE = "it-adj-to-accept";

const MOD = "(?:(?:not|very|so|really|quite)\\s+)?";
const FOR = "(?:for\\s+[a-z]+(?:\\s+[a-z]+)?\\s+)?";

function lexicon(ctx: RuleContext) {
  const nouns = new Set<string>(), adjectives = new Set<string>(), bareVerbs = new Set<string>();
  const ing = new Map<string, string>(); // base -> verb-ing
  for (const { item } of ctx.bank.values()) {
    if (item.pos === "noun") for (const f of surfaceForms(item)) nouns.add(f);
    if (item.pos === "adjective") adjectives.add(item.word.toLowerCase());
  }
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb" || item.word.includes(" ")) continue;
    const base = item.word.toLowerCase();
    if (!nouns.has(base) && !BARE_NOUN_VERBS.has(base)) bareVerbs.add(base); // "It was hard work": work is a noun there
    const g = [...surfaceForms(item)].find((f) => f.endsWith("ing") && f !== base);
    if (g && !ing.has(base)) ing.set(base, g);
  }
  return { adjectives, bareVerbs, ing };
}

export function checkItAdjToForm(ctx: RuleContext): Problem[] {
  const { adjectives, bareVerbs } = lexicon(ctx);
  const bare = new RegExp(`\\bit(?:'s|\\s+is|\\s+was|\\s+isn't|\\s+wasn't)\\s+${MOD}([a-z]+)\\s+(?:for\\s+(?!to\\b)[a-z]+\\s+)?([a-z]+)\\b`, "g");
  const noIt = new RegExp(`^(?:is|was)\\s+${MOD}([a-z]+)\\s+${FOR}to\\s+[a-z]`);
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          if (f.drill || f.bilingual) continue;
          for (const raw of f.text.split(/(?<=[.!?])\s+|\n+/)) {
            const s = raw.replace(/[’]/g, "'").toLowerCase().replace(/^\W+/, "").trim();
            if (!s) continue;
            const missingTo = [...s.matchAll(bare)].some((m) => adjectives.has(m[1]) && bareVerbs.has(m[2]));
            const nm = noIt.exec(s);
            const missingIt = !!nm && adjectives.has(nm[1]) && !s.endsWith("?");
            if (missingTo) problems.push({ rule: IT_ADJ_TO_FORM_RULE, file, id: ex.id, message: `${f.field} "${raw.trim()}": It is + adjective needs to before the verb ("It is easy to learn English", "It is difficult for me to speak").` });
            else if (missingIt) problems.push({ rule: IT_ADJ_TO_FORM_RULE, file, id: ex.id, message: `${f.field} "${raw.trim()}": the sentence needs its subject It ("It is important to save water"); Thai has no word for it, English does.` });
          }
        }
      }
    }
  }
  return problems;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "It is (not / very) ADJ (for X) to VERB rest" <-> "VERB-ing rest is (not / very) ADJ (for X)" for one accepted answer. */
export function itAdjToVariants(sentence: string, ing: ReadonlyMap<string, string>, adjectives: ReadonlySet<string>): string[] {
  const t = sentence.trim().replace(/[’]/g, "'");
  const a = new RegExp(`^it(?:'s|\\s+(is|was))\\s+(${MOD})([a-z]+)\\s+(${FOR})to\\s+([a-z]+)(.*?)[.!]?$`, "i").exec(t);
  if (a && adjectives.has(a[3].toLowerCase())) {
    const g = ing.get(a[5].toLowerCase());
    if (!g) return [];
    const be = (a[1] ?? "is").toLowerCase();
    return [`${cap(g)}${a[6]} ${be} ${a[2].toLowerCase()}${a[3]}${a[4] ? ` ${a[4].trim()}` : ""}`.replace(/\s+/g, " ").trim()];
  }
  const b = new RegExp(`^([a-z]+ing)\\b(.*?)\\s+(is|was)\\s+(${MOD})([a-z]+)((?:\\s+for\\s+[a-z]+(?:\\s+[a-z]+)?)?)[.!]?$`, "i").exec(t);
  if (b && adjectives.has(b[5].toLowerCase())) {
    const base = [...ing.entries()].find(([, g]) => g === b[1].toLowerCase())?.[0];
    if (!base) return [];
    return [`It ${b[3].toLowerCase()} ${b[4].toLowerCase()}${b[5]}${b[6] ? ` ${b[6].trim()}` : ""} to ${base}${b[2]}`.replace(/\s+/g, " ").trim()];
  }
  return [];
}

const norm = (s: string) => canonicalAnswer(normalizeAnswer(s));
export function checkItAdjToAccept(ctx: RuleContext): Problem[] {
  const { adjectives, ing } = lexicon(ctx);
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const accepted = new Set(ex.accept.map(norm));
        const missing: string[] = [];
        for (const a of ex.accept) for (const v of itAdjToVariants(a, ing, adjectives)) if (!accepted.has(norm(v)) && !missing.some((m) => norm(m) === norm(v))) missing.push(v);
        if (missing.length) problems.push({ rule: IT_ADJ_TO_ACCEPT_RULE, file, id: ex.id, message: `accept has It is + adjective + to or a verb-ing subject but not the other: add ${missing.map((m) => `"${m}"`).join(", ")}. Both are right ("It is important to save water" = "Saving water is important"); the grader does not rebuild the sentence.` });
      }
    }
  }
  return problems;
}
