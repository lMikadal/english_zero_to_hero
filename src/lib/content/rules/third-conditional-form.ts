// Rules for the third conditional (phase 4 week 46: 316 if + had + past participle, would have + past participle; 317 would've, I'd have),
// the classic mistakes of Thai learners. Read in every learner-facing English text and accepted answer; grammar cards are skipped.
//  "third-conditional-form"  (ERROR)   would in the if clause ("If I would have known", "If I'd have known", "if I would've known": the if clause
//                                      takes had + participle), and would / could / should / might / must (+ not) + have + a past form that is not
//                                      the participle ("would have went", "could have saw", "would've ate"; had went is past-perfect-form); since
//                                      weeks 47-48 also may / can't / cannot / mustn't / mightn't have ("should have went", "must have went", "can't have went").
//                                      Not reported: an indirect question ("I do not know if he would have come"), participles spelled like the past
//                                      (left, caught, put, met).
//  "third-conditional-mixed" (WARNING) if + had + participle and would + a base verb in a sentence about a finished past time (yesterday, last ...,
//                                      ago, that day): the result is in the past too, so it is would have + participle ("If I had left earlier
//                                      yesterday, I would have caught the bus"). A real mixed conditional about now ("..., I would be a doctor now")
//                                      is not reported; a warning because the course does not teach mixed conditionals but they are English.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { surfaceForms } from "./lexicon";
import { CLAUSE_SUBJECT, checkedEnglish, hasConditionIf } from "./grammar-not-yet";

export const THIRD_CONDITIONAL_FORM_RULE = "third-conditional-form";
export const THIRD_CONDITIONAL_MIXED_RULE = "third-conditional-mixed";

function forms(ctx: RuleContext) {
  const participles = new Set<string>(["been", "gone"]), wrongPast = new Set<string>(), bases = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb") continue;
    bases.add(item.word.toLowerCase().split(/\s+/)[0]);
    const pp = (item.forms?.pastParticiple ?? "").toLowerCase().split("/").map((x) => x.trim()).filter(Boolean);
    const past = (item.forms?.past ?? "").toLowerCase().split("/").map((x) => x.trim()).filter(Boolean);
    for (const x of pp) participles.add(x);
    if (!pp.length) for (const f of surfaceForms(item)) if (/ed$/.test(f) && f !== item.word.toLowerCase()) participles.add(f);
    if (pp.length) for (const x of past) if (!pp.includes(x)) wrongPast.add(x);
  }
  for (const x of participles) wrongPast.delete(x);
  return { participles, wrongPast, bases };
}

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

const IF_WOULD_HAVE = new RegExp(`\\bif\\s+(?:${CLAUSE_SUBJECT}\\s+(?:would(?:n't)?(?:\\s+not)?\\s+have|would(?:n't)?'ve)|(?:i|you|he|she|it|we|they)'d\\s+have)\\s+([a-z]+)`);
const MODAL_HAVE = /\b(?:would|wouldn't|could|couldn't|should|shouldn't|might|mightn't|must|mustn't|may|can't|cannot|(?:i|you|he|she|it|we|they)'d)(?:\s+not)?\s+have\s+([a-z]+)|\b(?:would|could|should|might|must)(?:n't)?'ve\s+([a-z]+)/g;

export function checkThirdConditionalForm(ctx: RuleContext): Problem[] {
  const { participles, wrongPast } = forms(ctx);
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    const m = IF_WOULD_HAVE.exec(s);
    if (m && hasConditionIf(s) && (participles.has(m[1]) || wrongPast.has(m[1]) || /ed$/.test(m[1]))) {
      problems.push({ rule: THIRD_CONDITIONAL_FORM_RULE, file, id, message: `${where} "${raw}": the if clause takes had + past participle, and would have goes in the other clause: "If I had known, I would have come", never "If I would have known".` });
      return;
    }
    const bad = [...s.matchAll(MODAL_HAVE)].map((x) => x[1] ?? x[2]).find((w) => wrongPast.has(w));
    if (bad) problems.push({ rule: THIRD_CONDITIONAL_FORM_RULE, file, id, message: `${where} "${raw}": after would / could / should have the verb is the past participle, not the past form "${bad}" ("would have gone", "could have seen").` });
  });
  return problems;
}

const PAST_TIME = /\b(?:yesterday|last\s+[a-z]+|ago|that\s+(?:day|morning|evening|night|week))\b/;
const NOW = /\b(?:now|today|still|these\s+days)\b/;
export function checkThirdConditionalMixed(ctx: RuleContext): Problem[] {
  const { participles, bases } = forms(ctx);
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    if (!hasConditionIf(s) || !PAST_TIME.test(s) || NOW.test(s)) return;
    const ifHad = [...s.matchAll(/\bif\s+(?:[a-z]+\s+){1,2}?(?:had|'d)\s+(?:not\s+|never\s+|already\s+)?([a-z]+)/g)].some((m) => participles.has(m[1])) ||
      [...s.matchAll(/\bif\s+(?:i|you|he|she|we|they)'d\s+(?:not\s+|never\s+)?([a-z]+)/g)].some((m) => participles.has(m[1]));
    if (!ifHad) return;
    const wouldBase = [...s.matchAll(/\b(?:would(?:n't)?(?:\s+not)?|(?:i|you|he|she|we|they)'d(?:\s+not)?)\s+([a-z]+)/g)].some((m) => m[1] !== "have" && m[1] !== "like" && m[1] !== "love" && bases.has(m[1]));
    if (wouldBase) problems.push({ rule: THIRD_CONDITIONAL_MIXED_RULE, file, id, severity: "warning", message: `${where} "${raw}": the if clause is about a finished past time, so the result is in the past too: would have + past participle ("If I had left earlier yesterday, I would have caught the bus").` });
  });
  return problems;
}
