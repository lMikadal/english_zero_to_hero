// Rule "duration-facts" (WARNING): how long the cast has done something is a fixed fact (the table below, mirrored in docs/CAST.md with day ids):
//   Dan has worked at the hospital for 8 years (d162), Rose has taught for 6 (d162), Nan has taught for 12 (d165), Mali has painted for 30 (d165, d169),
//   Leo has played football for 3 years = since he was six (d162), Ray retired 10 years ago (d162), Dan and Rose married 10 years ago (d169).
// Read: "<Name> has/have <participle> ... for N years" and "<Name> retired / married N years ago" in every learner-facing English. Other verbs, other people and "since" are not read.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";

export const DURATION_FACTS_RULE = "duration-facts";
/** `verb` is the participle (perfect) or the past form (ago) that marks the fact; `years` is the true number. */
export const DURATION_FACTS: readonly { who: string; verb: RegExp; years: number; ago?: true }[] = [
  { who: "Dan", verb: /\b(?:worked|works)\b/, years: 8 },
  { who: "Rose", verb: /\btaught\b/, years: 6 },
  { who: "Nan", verb: /\btaught\b/, years: 12 },
  { who: "Mali", verb: /\bpainted\b/, years: 30 },
  { who: "Leo", verb: /\bplayed football\b/, years: 3 },
  { who: "Ray", verb: /\bretired\b/, years: 10, ago: true },
  { who: "Dan and Rose", verb: /\b(?:got\s+)?married\b/, years: 10, ago: true },
];
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };
const num = (s: string): number | undefined => (/^\d+$/.test(s) ? Number(s) : WORDS[s.toLowerCase()]);

export function wrongDurationClaims(text: string): { who: string; said: number; years: number; sentence: string }[] {
  const out: { who: string; said: number; years: number; sentence: string }[] = [];
  for (const raw of text.replace(/[’]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = raw.trim();
    if (!sentence || /\?\s*$/.test(sentence)) continue;
    for (const f of DURATION_FACTS) {
      if (!new RegExp(`\\b${f.who}\\b`).test(sentence)) continue;
      if (f.who !== "Dan and Rose" && new RegExp(`\\b${f.who}\\s+and\\b|\\band\\s+${f.who}\\b`).test(sentence)) continue;
      const m = f.ago ? /\b([a-z0-9-]+)\s+years?\s+ago\b/i.exec(sentence) : /\bfor\s+([a-z0-9-]+)\s+years?\b/i.exec(sentence);
      if (!m || !f.verb.test(sentence)) continue;
      if (!f.ago && !/\b(?:has|have|'s)\b/.test(sentence)) continue;
      const said = num(m[1]);
      if (said !== undefined && said !== f.years) out.push({ who: f.who, said, years: f.years, sentence });
    }
  }
  return out;
}

export function checkDurationFacts(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const report = (file: string, id: string, where: string, c: { who: string; said: number; years: number; sentence: string }) =>
    problems.push({ rule: DURATION_FACTS_RULE, file, id, severity: "warning", message: `${where} "${c.sentence}": ${c.who} -> ${c.years} years in the lessons (docs/CAST.md), not ${c.said}.` });
  for (const [id] of ctx.taughtIn) {
    const entry = ctx.bank.get(id);
    entry?.item.examples.forEach((ex, i) => { for (const c of wrongDurationClaims(ex.en)) report(entry.file, id, `examples[${i}]`, c); });
  }
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) for (const c of wrongDurationClaims(f.text)) report(file, ex.id, f.field, c);
      }
    }
  }
  return problems;
}
