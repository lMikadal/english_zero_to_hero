// Week 38 (modals-deduction, day 260): two mistakes Thai learners make with deduction and possibility.
// Rule "deduction-form" (WARNING): "mustn't be" / "must not be" + a state, a noun phrase or a name is a rule word used for a deduction: the negative
// deduction is "can't be" (He can't be at home; That can't be true). A warning, because "You mustn't be + a behaviour" is a real rule ("You mustn't be
// late"), and the closed list of states (deduction.ts) only guesses which meaning the author wanted.
// Rule "maybe-form" (ERROR): "maybe" is an adverb at the start of a sentence (Maybe he is tired); "may be" is the verb (He may be tired). A subject +
// "maybe" + a state, an adjective of the bank or a noun phrase ("He maybe tired", "It maybe the cat") and a sentence that starts "May be" + a subject
// ("May be he is at home") are always wrong.
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { DEDUCTION_COMPLEMENT, hasMustntDeduction, markMonthMay } from "./deduction";
import { checkedEnglish } from "./grammar-not-yet";

export const DEDUCTION_FORM_RULE = "deduction-form";
export const MAYBE_FORM_RULE = "maybe-form";
const SUBJECTS = ["i", "you", "he", "she", "it", "we", "they", "that", "this", ...PROPER_NAMES.map((n) => n.toLowerCase())];

/** Every sentence of every learner-facing English field (and accepted answer), with the exercise it belongs to. */
function sentences(ctx: RuleContext): { file: string; id: string; field: string; raw: string }[] {
  const out: { file: string; id: string; field: string; raw: string }[] = [];
  for (const { file, sections } of ctx.units) for (const section of sections) for (const ex of section.exercises) {
    if (ex.type === "grammar_note") continue; // the card shows the mistake on purpose (in Thai text, but examples could too)
    for (const f of checkedEnglish(ex)) {
      if (f.drill) continue;
      for (const raw of f.text.split(/(?<=[.!?])\s+|\n+/)) if (raw.trim()) out.push({ file, id: ex.id, field: f.field, raw: raw.trim() });
    }
  }
  return out;
}

export function checkDeductionForm(ctx: RuleContext): Problem[] {
  return sentences(ctx).filter(({ raw }) => hasMustntDeduction(raw.replace(/[’]/g, "'").toLowerCase())).map(({ file, id, field, raw }) => ({
    rule: DEDUCTION_FORM_RULE, file, id, severity: "warning" as const,
    message: `${field} "${raw}": "mustn't be" is a rule (You mustn't be late). A deduction that something is not true is "can't be" (He can't be at home. That can't be true). Use "can't be" here, or rewrite the sentence as a rule.`,
  }));
}

export function checkMaybeForm(ctx: RuleContext): Problem[] {
  const adjectives = [...ctx.bank.values()].filter(({ item }) => item.pos === "adjective").map(({ item }) => item.word.toLowerCase()).filter((w) => /^[a-z]+$/.test(w));
  const afterMaybe = new RegExp(`\\b(?:${SUBJECTS.join("|")})\\s+maybe\\s+(?:${DEDUCTION_COMPLEMENT}|(?:${[...adjectives, "late", "early", "here", "there"].join("|")})\\b|(?:at|in|on)\\s+[a-z])`);
  const startMayBe = new RegExp(`^May\\s+be\\s+(?:I|you|he|she|it|we|they|${PROPER_NAMES.join("|")})\\b`);
  return sentences(ctx).filter(({ raw }) => afterMaybe.test(raw.replace(/[’]/g, "'").toLowerCase()) || startMayBe.test(markMonthMay(raw).trim())).map(({ file, id, field, raw }) => ({
    rule: MAYBE_FORM_RULE, file, id,
    message: `${field} "${raw}": "maybe" (อาจจะ) is one word at the start of a sentence (Maybe he is tired); "may be" is the verb after a subject (He may be tired). Write "Maybe he is ..." or "He may be ...".`,
  }));
}
