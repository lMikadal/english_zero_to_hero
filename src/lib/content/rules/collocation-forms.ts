// Rules for weeks 32-33, the classic mistakes of Thai learners. Read in every learner-facing English text and accepted answer;
// grammar cards are skipped (a card shows the mistake on purpose).
//  "make-do-form"       (ERROR)   make and do swapped with a noun of the shared table MAKE_DO ("do a mistake", "make homework"). The table is
//                                 the list the day-218 card teaches from; add a noun there, never in a second place.
//  "both-either-form"   (ERROR)   "both ... or", "neither ... or", "either ... nor", and neither with a negative verb ("Neither ... doesn't").
//  "as-as-form"         (ERROR)   "as tall than" and a comparative inside as ... as ("as taller as", "as more expensive as").
//  "passive-form"       (ERROR)   be + the past form or the base form of a verb whose participle is different ("are wrote", "is grow"), and "is been".
//  "passive-missing-be" (WARNING) a participle that only the passive / perfect uses, with no be or have before it ("Rice grown in Thailand."):
//                                 a full sentence needs is / are. A warning: a headline or a label may drop it on purpose.
//  "passive-vague-agent" (WARNING) by someone / somebody / people / a man / a woman after be + participle: the passive is used BECAUSE
//                                 the doer is unknown or unimportant, so leave the by-phrase out ("The dog was found at the market").
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { ADJECTIVE_PARTICIPLES, checkedEnglish } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const MAKE_DO_FORM_RULE = "make-do-form";
export const BOTH_EITHER_FORM_RULE = "both-either-form";
export const AS_AS_FORM_RULE = "as-as-form";
export const PASSIVE_FORM_RULE = "passive-form";
export const PASSIVE_MISSING_BE_RULE = "passive-missing-be";
export const PASSIVE_VAGUE_AGENT_RULE = "passive-vague-agent";

/** The nouns that go with make and with do (singular; a plural -s / -es is read too). One table for the card, the lessons and the rule. */
export const MAKE_DO: { readonly make: readonly string[]; readonly do: readonly string[] } = {
  make: ["mistake", "bed", "decision", "cake", "noise", "soup", "dinner", "breakfast", "lunch", "promise", "effort", "progress", "list", "plan", "mess", "money", "friends", "call", "tea", "coffee", "sandwich", "salad", "choice", "appointment", "reservation", "booking"],
  do: ["homework", "housework", "dishes", "laundry", "shopping", "exercise", "puzzle", "job", "favour", "research", "business", "chores", "cleaning", "cooking", "ironing", "washing", "best", "test", "exam"],
};
const MAKE_FORMS = new Set(["make", "makes", "made", "making"]);
const DO_FORMS = new Set(["do", "does", "did", "doing", "done"]);
const DETS = new Set(["a", "an", "the", "my", "your", "his", "her", "our", "their", "some", "any", "no", "this", "that", "these", "those"]);
const QUESTION_LEAD = new Set(["what", "where", "when", "why", "how", "who", "which", "whose", "and", "but", "or"]);
const NOT_A_MODIFIER = new Set(["i", "you", "he", "she", "it", "we", "they", "not", "to", "and", "or", "but", "me", "him", "us", "them", "is", "are", "was", "were", "if", "when", "because", "so", "with", "for", "in", "on", "at", "before", "after", "until", "about", "than", "as", "of", "from"]);
const singular = (w: string) => [w, w.replace(/s$/, ""), w.replace(/es$/, "")];

type Finder = (sentence: string, t: string[]) => { rule: string; message: string; severity?: "warning" }[];
function run(ctx: RuleContext, find: Finder): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          if (f.drill) continue;
          for (const raw of f.text.split(/(?<=[.!?])\s+|\n+/)) {
            const s = raw.replace(/[’]/g, "'").toLowerCase();
            for (const x of find(s, tokenize(raw))) problems.push({ rule: x.rule, file, id: ex.id, ...(x.severity ? { severity: x.severity } : {}), message: `${f.field} "${raw.trim()}": ${x.message}` });
          }
        }
      }
    }
  }
  return problems;
}

/** The noun of `nouns` that is the object of the verb at t[i]: right after it, after a determiner, or after a determiner / nothing + one modifier. */
function objectNoun(t: string[], i: number, nouns: readonly string[]): string | undefined {
  let j = i + 1;
  if (DETS.has(t[j] ?? "")) j++;
  for (const k of [j, j + 1]) {
    if (k > j && (NOT_A_MODIFIER.has(t[j] ?? "") || MAKE_FORMS.has(t[j] ?? "") || DO_FORMS.has(t[j] ?? ""))) break;
    const hit = singular(t[k] ?? "").find((x) => nouns.includes(x)) ?? (nouns.includes(t[k] ?? "") ? t[k] : undefined);
    if (hit) return t[k + 1] === "list" ? undefined : hit; // "make a shopping list"
  }
  return undefined;
}

export const checkMakeDoForm = (ctx: RuleContext): Problem[] => run(ctx, (_s, t) => {
  for (let i = 0; i < t.length; i++) {
    if (DO_FORMS.has(t[i])) {
      const auxiliary = (t[i] !== "doing" && t[i] !== "done") && (i === 0 || QUESTION_LEAD.has(t[i - 1]) || t[i + 1] === "not");
      const noun = auxiliary ? undefined : objectNoun(t, i, MAKE_DO.make);
      if (noun) return [{ rule: MAKE_DO_FORM_RULE, message: `"${noun}" goes with make, not do: "make ${["mistake", "decision", "cake", "list", "plan", "promise", "call", "sandwich", "salad", "choice", "reservation", "booking"].includes(noun) ? "a " : ["bed"].includes(noun) ? "the " : ""}${noun}".` }];
    }
    if (MAKE_FORMS.has(t[i])) {
      const noun = objectNoun(t, i, MAKE_DO.do);
      if (noun) return [{ rule: MAKE_DO_FORM_RULE, message: `"${noun}" goes with do, not make: "do ${["dishes", "laundry", "shopping", "cleaning", "cooking", "ironing", "washing"].includes(noun) ? "the " : ""}${noun}".` }];
    }
  }
  return [];
});

export const checkBothEitherForm = (ctx: RuleContext): Problem[] => run(ctx, (s) => {
  if (/\bboth\b(?![^.;,]*\band\b)[^.;,]*\bor\b/.test(s)) return [{ rule: BOTH_EITHER_FORM_RULE, message: `both goes with and ("both Leo and Ann"); or goes with either ("either tea or coffee").` }];
  if (/\bneither\b(?![^.;,]*\bnor\b)[^.;,]*\bor\b/.test(s)) return [{ rule: BOTH_EITHER_FORM_RULE, message: `neither goes with nor ("neither Dan nor Rose"), not with or.` }];
  if (/\beither\b[^.;]*\bnor\b/.test(s) && !/\bneither\b/.test(s)) return [{ rule: BOTH_EITHER_FORM_RULE, message: `either goes with or ("either tea or coffee"); nor goes with neither.` }];
  if (/\bneither\b[^.;]*(?:\b(?:not|never)\b|n't\b)/.test(s)) return [{ rule: BOTH_EITHER_FORM_RULE, message: `neither is already negative, so the verb stays positive ("Neither Leo nor Ann likes fish"), never "neither ... doesn't".` }];
  return [];
});

export function checkAsAsForm(ctx: RuleContext): Problem[] {
  const comparatives = new Set<string>(["better", "worse", "more", "less"]);
  for (const { item } of ctx.bank.values()) {
    const c = item.forms?.comparative?.toLowerCase();
    if (item.pos === "adjective" && c && !/\s/.test(c)) comparatives.add(c);
  }
  return run(ctx, (s) => {
    if (/\bas\s+[a-z]+\s+than\b/.test(s)) return [{ rule: AS_AS_FORM_RULE, message: `as ... as takes a second as ("as tall as Ann"); than goes with a comparative ("taller than Ann").` }];
    if ([...s.matchAll(/\bas\s+([a-z]+)(?:\s+[a-z]+)?\s+as\b/g)].some((m) => comparatives.has(m[1]))) return [{ rule: AS_AS_FORM_RULE, message: `between as ... as the adjective keeps its plain form ("as tall as", "as expensive as"), never a comparative ("as taller as").` }];
    return [];
  });
}

const BE = new Set(["am", "is", "are", "was", "were", "be", "been", "being", "isn't", "aren't", "wasn't", "weren't"]);
const HAVE_OR_BE = new Set([...BE, "have", "has", "had", "haven't", "hasn't", "hadn't", "get", "gets", "got"]);
const AFTER_PARTICIPLE = new Set(["in", "by", "from", "at", "here", "there", "every", "with"]);

export function checkPassiveForm(ctx: RuleContext): Problem[] {
  const wrongPast = new Map<string, string>(), wrongBase = new Map<string, string>(), distinct = new Set<string>(), notVerbOnly = new Set<string>();
  for (const n of PROPER_NAMES) notVerbOnly.add(n.toLowerCase()); // "I am Rose": the name, not the past of rise
  for (const { item } of ctx.bank.values()) {
    const word = item.word.toLowerCase();
    if (item.pos !== "verb") { notVerbOnly.add(word); continue; }
    const pp = item.forms?.pastParticiple?.toLowerCase().split("/").map((x) => x.trim().split(/\s+/)[0]) ?? [];
    const past = item.forms?.past?.toLowerCase().split("/").map((x) => x.trim().split(/\s+/)[0]) ?? [];
    const base = word.split(/\s+/)[0];
    if (pp.length === 0 || base === "be") continue;
    for (const x of past) if (!pp.includes(x)) wrongPast.set(x, pp[0]);
    if (!pp.includes(base) && !pp.some((x) => /ed$/.test(x))) wrongBase.set(base, pp[0]); // irregular verbs only: "is open", "is empty", "is like" are be + adjective / preposition
    for (const x of pp) if (!past.includes(x) && x !== base) distinct.add(x);
  }
  return run(ctx, (s, t) => {
    if (s.includes("___")) return []; // a fill_blank text: the blank may be the be / have or the verb form
    if (/\b(?:am|is|are|was|were)\s+been\b/.test(s)) return [{ rule: PASSIVE_FORM_RULE, message: `"is been" does not exist: the passive is be + past participle ("The cake is made"), the present perfect is has been ("It has been made" comes later).` }];
    for (let i = 0; i < t.length - 1; i++) {
      if (!BE.has(t[i])) continue;
      const w = t[i + 1] === "not" ? t[i + 2] ?? "" : t[i + 1];
      if (wrongPast.has(w) && !notVerbOnly.has(w)) return [{ rule: PASSIVE_FORM_RULE, message: `after be the passive takes the past participle "${wrongPast.get(w)}", not the past form "${w}".` }];
      if (wrongBase.has(w) && !notVerbOnly.has(w) && i > 0) return [{ rule: PASSIVE_FORM_RULE, message: `after be the passive takes the past participle "${wrongBase.get(w)}", not the base form "${w}".` }];
    }
    const k = t.findIndex((w, i) => i >= 1 && distinct.has(w) && !notVerbOnly.has(w) && !ADJECTIVE_PARTICIPLES.has(w) && !t.slice(0, i).some((x) => HAVE_OR_BE.has(x) || /'(?:s|ve|re|m)$/.test(x)) && (t[i + 1] === undefined || AFTER_PARTICIPLE.has(t[i + 1])));
    if (k >= 1 && !/'(?:s|ve)\b/.test(s)) return [{ rule: PASSIVE_MISSING_BE_RULE, severity: "warning", message: `"${t[k]}" is a past participle with no be before it: a full passive sentence needs is / are ("Rice is grown in Thailand").` }];
    return [];
  });
}

export const checkPassiveVagueAgent = (ctx: RuleContext): Problem[] => run(ctx, (s) =>
  /\b(?:am|is|are|was|were|be|been|being|isn't|aren't|wasn't|weren't)\s+(?:not\s+)?[a-z]+\s+by\s+(?:someone|somebody|people|a\s+man|a\s+woman)\b/.test(s)
    ? [{ rule: PASSIVE_VAGUE_AGENT_RULE, severity: "warning", message: `"by someone / by people / by a man" tells the reader nothing: the passive is used because the doer is unknown or unimportant, so leave it out ("The dog was found at the market") or name the doer ("by a ruler", "by Rose").` }]
    : []);
