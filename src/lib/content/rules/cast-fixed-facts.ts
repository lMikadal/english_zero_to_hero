// Rule "cast-fixed-facts" (WARNING): facts about the cast that never change, kept in one table (the cast-facts rule only compares
// the claims of one week with each other, so it cannot say "Dan drinks coffee" is the truth). Today: Dan drinks coffee, Rose drinks tea
// (weeks 6-7 fixed them: "Dan always drinks coffee", "Rose always has tea. She never drinks coffee").
// Read in learner-facing English and vocab examples: a sentence with exactly ONE cast name, no negation and no question, where that
// person drinks or has the wrong drink within three words after the verb. NOT detected: pronouns ("She drank coffee" after a name),
// two names in one sentence, a drink named far from the verb.
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";

export const CAST_FIXED_FACTS_RULE = "cast-fixed-facts";
export const FIXED_FACTS: readonly { who: string; drinks: string; never: string }[] = [
  { who: "Dan", drinks: "coffee", never: "tea" },
  { who: "Rose", drinks: "tea", never: "coffee" },
];
/** Where the cast lives, as the lessons state it (day 24 Nan "my house ... a small house", weeks 9 and 12 the family's white house and Mali's house). */
export const FIXED_HOMES: readonly { who: string; home: string }[] = [
  { who: "Leo", home: "house" }, { who: "Rose", home: "house" }, { who: "Mali", home: "house" }, { who: "Nan", home: "house" },
];

export function wrongHomeClaims(text: string): { who: string; sentence: string }[] {
  const out: { who: string; sentence: string }[] = [];
  for (const raw of text.replace(/[’‘ʼ´`]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = raw.trim();
    for (const { who } of FIXED_HOMES) {
      if (new RegExp(String.raw`\b${who}\s+(?:has|have|lives|live|owns)\b[^.?!]*\b(?:apartment|flat)\b|\b${who}'s\s+(?:apartment|flat)\b`, "i").test(sentence)) out.push({ who, sentence });
    }
  }
  return out;
}

/** Who wants to be what (week 15): Leo a pilot, his cousin a nurse. */
export const FIXED_DREAMS: readonly { who: string; job: string; pattern: RegExp }[] = [
  { who: "Leo", job: "pilot", pattern: /\bLeo\s+wants to be (?:a|an)\s+([a-z]+)/g },
  { who: "Leo's cousin", job: "nurse", pattern: /\bLeo's cousin\s+wants to be (?:a|an)\s+([a-z]+)/g },
];
export function wrongDreamClaims(text: string): { who: string; job: string; got: string; sentence: string }[] {
  const out: { who: string; job: string; got: string; sentence: string }[] = [];
  for (const raw of text.replace(/[’‘ʼ´`]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    for (const d of FIXED_DREAMS) for (const m of raw.matchAll(d.pattern)) if (m[1] !== d.job) out.push({ who: d.who, job: d.job, got: m[1], sentence: raw.trim() });
  }
  return out;
}

const NAME_RE = new RegExp(`\\b(${PROPER_NAMES.join("|")})\\b`, "g");
const VERB = String.raw`(?:drink|drinks|drank|has|have|had)`;

export function wrongDrinkClaims(text: string): { who: string; never: string; sentence: string }[] {
  const out: { who: string; never: string; sentence: string }[] = [];
  for (const raw of text.replace(/[’‘ʼ´`]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = raw.trim();
    if (!sentence || /\?\s*$/.test(sentence) || /\bnot\b|n't\b|\bnever\b/i.test(sentence)) continue;
    const names = new Set([...sentence.matchAll(NAME_RE)].map((m) => m[1]));
    if (names.size !== 1) continue;
    for (const fact of FIXED_FACTS) {
      if (!names.has(fact.who)) continue;
      if (new RegExp(String.raw`\b${VERB}\b(?:\s+\w+){0,3}?\s+${fact.never}\b`, "i").test(sentence)) out.push({ who: fact.who, never: fact.never, sentence });
    }
  }
  return out;
}

export function checkCastFixedFacts(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const report = (file: string, id: string, where: string, c: { who: string; never: string; sentence: string }) => {
    const f = FIXED_FACTS.find((x) => x.who === c.who)!;
    problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id, severity: "warning", message: `${where} "${c.sentence}": ${c.who} drinks ${f.drinks}, never ${c.never} (a fixed fact of the cast since weeks 6-7). Change the drink or the person.` });
  };
  const reportHome = (file: string, id: string, where: string, c: { who: string; sentence: string }) =>
    problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id, severity: "warning", message: `${where} "${c.sentence}": ${c.who} lives in a house (a fixed fact of the cast: day 24 and the family weeks), not in an apartment. Use another person (Leo's cousin has an apartment) or "house".` });
  const reportDream = (file: string, id: string, where: string, c: { who: string; job: string; got: string; sentence: string }) =>
    problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id, severity: "warning", message: `${where} "${c.sentence}": ${c.who} wants to be a ${c.job} (week 15), not a ${c.got}.` });
  for (const [id] of ctx.taughtIn) {
    const entry = ctx.bank.get(id);
    entry?.item.examples.forEach((ex, i) => { for (const c of wrongDrinkClaims(ex.en)) report(entry.file, id, `examples[${i}]`, c); for (const c of wrongHomeClaims(ex.en)) reportHome(entry.file, id, `examples[${i}]`, c); for (const c of wrongDreamClaims(ex.en)) reportDream(entry.file, id, `examples[${i}]`, c); });
  }
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) { for (const c of wrongDrinkClaims(f.text)) report(file, ex.id, f.field, c); for (const c of wrongHomeClaims(f.text)) reportHome(file, ex.id, f.field, c); for (const c of wrongDreamClaims(f.text)) reportDream(file, ex.id, f.field, c); }
      }
    }
  }
  return problems;
}
