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
  for (const [id] of ctx.taughtIn) {
    const entry = ctx.bank.get(id);
    entry?.item.examples.forEach((ex, i) => { for (const c of wrongDrinkClaims(ex.en)) report(entry.file, id, `examples[${i}]`, c); });
  }
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) for (const c of wrongDrinkClaims(f.text)) report(file, ex.id, f.field, c);
      }
    }
  }
  return problems;
}
