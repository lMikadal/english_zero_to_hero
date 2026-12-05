// Rules for the regret, wish and deduction structures of phase 4 weeks 47-48 (should have 323, wish 324, must / might / can't have 330,
// non-defining relatives 331; the structures themselves are grammar-not-yet gates). Read in every learner-facing English text and accepted answer;
// grammar cards are skipped (they show the wrong form on purpose).
//  "modal-of"             (ERROR)   should of / must of / would of / could of / might of + a verb ("You should of gone"): the weak 've /əv/ sounds like
//                                   "of", but the word is have (should have gone, should've gone).
//  "wish-form"            (ERROR)   wish + a subject + a present form ("I wish I have more time", "I wish I can swim", "Leo wishes he is taller"):
//                                   a wish about now takes the past (I wish I had, I wish I could, he was / were).
//  "wish-would"           (WARNING) I wish I would ... / we wish we would ... for your own wish ("I wish I would have more time"): use I wish I had / could.
//                                   "I wish you would call me" (a complaint about someone else) is English and not read.
//  "must-past-obligation" (WARNING) must / mustn't + a base verb in a sentence with a finished past time (yesterday, last ..., ago): a past duty is
//                                   had to ("Yesterday I had to go to work"). Not read: must have + participle (a guess about the past), must be, and
//                                   must in a reported statement or a that clause ("Yesterday the doctor said that I must rest", "Leo learned last week that we
//                                   must not waste water": a rule that is still true). A warning because the rule reads words only.
//  "non-defining-that"    (ERROR)   that after a comma in a non-defining relative clause: a name + comma + that + a clause ("Leo, that is nine, ...") or a
//                                   noun + comma + that ... + a second comma ("My brother, that lives in Bangkok, is ..."); use who / which. A comma + that
//                                   with no second comma ("It was a good day, that is true") is not read.
//  "body-part-possessive" (WARNING) a person subject + injure / hurt / break / cut + the + a body part ("Nan injured the ankle"): English says
//                                   whose body part it is (her ankle, my knee). Review PR 123 (d326 had "the ankle" accepts).
//  "wish-could-past"      (WARNING) I wish I could ... in a text that tells a finished time (yesterday, last ..., ago) and has no now / today: a wish
//                                   about a finished event is I wish I had + participle ("I wish I had stayed longer"). Review PR 123 (d335-read-01).
// (should have went / must have went: the past form after a perfect modal is the rule "third-conditional-form".)
import { PARTICIPLES } from "@/lib/answers/equivalents";
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";
import { surfaceForms } from "./lexicon";

export const MODAL_OF_RULE = "modal-of";
export const WISH_FORM_RULE = "wish-form";
export const WISH_WOULD_RULE = "wish-would";
export const MUST_PAST_OBLIGATION_RULE = "must-past-obligation";
export const NON_DEFINING_THAT_RULE = "non-defining-that";

const NAMES = PROPER_NAMES.map((n) => n.toLowerCase());

function sentences(ctx: RuleContext, read: (file: string, id: string, where: string, raw: string, s: string) => void) {
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          if (f.drill || f.bilingual) continue;
          for (const raw of f.text.split(/(?<=[.!?])\s+|\n+/)) {
            const s = raw.replace(/[’]/g, "'").toLowerCase();
            if (s.trim()) read(file, ex.id, f.field, raw.trim(), s);
          }
        }
      }
    }
  }
}

function verbForms(ctx: RuleContext) {
  const pastLike = new Set<string>(["been", "gone"]), bases = new Set<string>(), nouns = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos === "noun") for (const f of surfaceForms(item)) nouns.add(f);
    if (item.pos !== "verb") continue;
    bases.add(item.word.toLowerCase().split(/\s+/)[0]);
    for (const k of ["past", "pastParticiple"] as const) for (const x of (item.forms?.[k] ?? "").toLowerCase().split("/")) if (x.trim()) pastLike.add(x.trim());
    for (const f of surfaceForms(item)) if (/ed$/.test(f) && f !== item.word.toLowerCase()) pastLike.add(f);
  }
  return { pastLike, bases, nouns };
}

const MODAL_OF = /\b(?:would|could|should|must|might|may)(?:n't)?\s+of\s+([a-z]+)/g;
export function checkModalOf(ctx: RuleContext): Problem[] {
  const { pastLike } = verbForms(ctx);
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    const m = [...s.matchAll(MODAL_OF)].find((x) => pastLike.has(x[1]) || PARTICIPLES.has(x[1]) || /ed$/.test(x[1]));
    if (m) problems.push({ rule: MODAL_OF_RULE, file, id, message: `${where} "${raw}": "${m[0]}" is how "have" sounds (/əv/), but the word is have: "should have gone" or "should've gone", never "should of gone".` });
  });
  return problems;
}

const WISH_SUBJECT = `(?:i|you|he|she|it|we|they|${NAMES.join("|")}|(?:the|my|your|his|her|our|their)\\s+[a-z]+)`;
const WISH_NEXT = new RegExp(`\\bwish(?:es|ed)?\\s+(?:that\\s+)?${WISH_SUBJECT}\\s+([a-z']+)`, "g");
const PRESENT_AFTER_WISH = new Set(["have", "has", "am", "is", "are", "can", "will", "don't", "doesn't", "do", "does"]);
export function checkWishForm(ctx: RuleContext): Problem[] {
  const { bases } = verbForms(ctx);
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    const m = [...s.matchAll(WISH_NEXT)].find((x) => PRESENT_AFTER_WISH.has(x[1]) || (/s$/.test(x[1]) && bases.has(x[1].slice(0, -1))));
    if (m) problems.push({ rule: WISH_FORM_RULE, file, id, message: `${where} "${raw}": after wish the verb goes one step into the past ("${m[1]}" is present): "I wish I had more time", "I wish I could swim", "He wishes he was taller". For a hope that can come true use hope ("I hope you have a good trip").` });
  });
  return problems;
}

const WISH_WOULD = /\b(?:i\s+wish(?:ed)?\s+i|we\s+wish(?:ed)?\s+we)\s+(?:would|wouldn't|'d\s+(?!known|been|had|gone|seen|done|left|taken|eaten|forgotten|[a-z]+ed\b))/;
export function checkWishWould(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    if (WISH_WOULD.test(s)) problems.push({ rule: WISH_WOULD_RULE, file, id, severity: "warning", message: `${where} "${raw}": for your own wish, use the past or could, not would: "I wish I had more time", "I wish I could go". "I wish you would ..." (about someone else) is fine.` });
  });
  return problems;
}

const PAST_TIME = /\b(?:yesterday|last\s+(?:night|week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekend|summer|winter|spring)|ago)\b/;
export function checkMustPastObligation(ctx: RuleContext): Problem[] {
  const { bases } = verbForms(ctx);
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    if (!PAST_TIME.test(s)) return;
    for (const m of s.matchAll(/\b(must|mustn't)\s+(?:not\s+)?([a-z]+)/g)) {
      const verb = m[2];
      if (verb === "be" || verb === "have" || !bases.has(verb)) continue;
      const before = s.slice(0, m.index);
      if (/\b(?:said|says|told|that|learned|learnt|knew|know|knows|think|thought|realised)\b/.test(before)) continue; // must inside a reported or that clause keeps its meaning
      problems.push({ rule: MUST_PAST_OBLIGATION_RULE, file, id, severity: "warning", message: `${where} "${raw}": a duty in the past is had to, not must ("Yesterday I had to go to work"; "didn't have to" for no duty). must have + past participle is a guess ("He must have gone home").` });
      return;
    }
  });
  return problems;
}

export function checkNonDefiningThat(ctx: RuleContext): Problem[] {
  const { nouns, bases, pastLike } = verbForms(ctx);
  const clauseStart = (w: string) => ["i", "you", "he", "she", "we", "they", "is", "was", "are", "were", "has", "had", "can", "could", "will", "lives", "lived"].includes(w) || bases.has(w) || pastLike.has(w) || NAMES.includes(w) || (/s$/.test(w) && bases.has(w.slice(0, -1)));
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    const t = s.match(/[a-z]+(?:'[a-z]+)?|[,:;]/g) ?? [];
    for (let i = 2; i < t.length - 1; i++) {
      if (t[i] !== "that" || t[i - 1] !== ",") continue;
      const prev = t[i - 2];
      if (!clauseStart(t[i + 1])) continue;
      if (/\b(?:said|says|say|told)$/.test(prev)) continue;
      const closed = t.slice(i + 2).includes(",");
      if (NAMES.includes(prev) || (nouns.has(prev) && closed)) {
        problems.push({ rule: NON_DEFINING_THAT_RULE, file, id, message: `${where} "${raw}": after a comma (extra information) the relative word is who or which, never that: "Leo, who is nine, ...", "Songkran, which is in April, ...". Without the commas, that is fine ("the festival that I love").` });
        return;
      }
    }
  });
  return problems;
}

export const BODY_PART_POSSESSIVE_RULE = "body-part-possessive";
export const BODY_PARTS = ["ankle", "knee", "leg", "arm", "hand", "back", "neck", "shoulder", "foot", "head", "finger", "toe", "wrist", "elbow", "nose", "eye", "ear"];
const PERSON = `(?:i|you|he|she|we|they|${NAMES.join("|")})`;
const BODY_PART_THE = new RegExp(`\\b${PERSON}\\s+(?:(?:has|have|had|just|also)\\s+)*(?:injure|injures|injured|hurt|hurts|break|breaks|broke|broken|cut|cuts)\\s+the\\s+(${BODY_PARTS.join("|")})s?\\b`);
export function checkBodyPartPossessive(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    const m = BODY_PART_THE.exec(s);
    if (m) problems.push({ rule: BODY_PART_POSSESSIVE_RULE, file, id, severity: "warning", message: `${where} "${raw}": a person hurts their own body part: "injured her ${m[1]}", "hurt my ${m[1]}", not "the ${m[1]}".` });
  });
  return problems;
}

export const WISH_COULD_PAST_RULE = "wish-could-past";
const FINISHED_TIME = /\b(?:yesterday|last\s+(?:night|week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekend|summer|winter|spring)|ago)\b/i;
export function checkWishCouldPast(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          if (f.drill || f.bilingual) continue;
          const t = f.text.replace(/[’]/g, "'");
          const m = /\b(?:i|we|he|she|they)\s+wish(?:es)?\s+(?:i|we|he|she|they)\s+could\b[^.!?]*/i.exec(t);
          if (!m || !FINISHED_TIME.test(t) || /\b(?:now|today|still|these\s+days)\b/i.test(t)) continue;
          problems.push({ rule: WISH_COULD_PAST_RULE, file, id: ex.id, severity: "warning", message: `${f.field} "${m[0].trim()}": this text tells a finished time, so a wish about it is I wish I had + past participle ("I wish I had stayed longer"); I wish I could is a wish about now.` });
        }
      }
    }
  }
  return problems;
}
