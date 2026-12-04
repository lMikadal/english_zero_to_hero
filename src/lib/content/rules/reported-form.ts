// Rules for reported statements (phase 4, week 42; the structure itself is the grammar-not-yet gate "reported-statements", day 288).
//  "said-me"              (ERROR)   said / says / say + a person + a clause ("He said me that he was tired"): say takes no person, use told me / said to me.
//                                   "Say them again" (them = the words) has no clause after it and is not read.
//  "told-that"            (ERROR)   told with no person before the clause ("He told that he was tired", "She told she would call"): told me that / said that.
//  "said-will"            (WARNING) said (that) + subject + will / won't / 'll in a model sentence: a report told later usually moves back to would. It is only a
//                                   warning because an unshifted will is right when the future is still ahead ("Dan said he will call tomorrow", told today);
//                                   extra accepted answers are not read (they may accept the unshifted form on purpose).
//  "reported-that-accept" (ERROR)   a translate_th_en accept with a reported statement must accept it with and without that (He said (that) he would come;
//                                   Rose told me (that) the shop was closed), told + person with said to + person, and "X said yesterday ..." when the Thai
//                                   puts เมื่อวาน after บอก. The grader does not add or drop words.
// Not checked: a time or place word that was not shifted ("He said he would come tomorrow", told days later): whether the report is later and elsewhere
// is in the story, not in the sentence (docs/FINDINGS.md week 42).
import { canonicalAnswer } from "@/lib/answers/equivalents";
import { normalizeAnswer } from "@/lib/answers/normalize";
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish, grammarGates, hasReportedStatement, isExtraAccept } from "./grammar-not-yet";

export const SAID_ME_RULE = "said-me";
export const TOLD_THAT_RULE = "told-that";
export const SAID_WILL_RULE = "said-will";
export const REPORTED_THAT_ACCEPT_RULE = "reported-that-accept";

const NAMES = PROPER_NAMES.map((n) => n.toLowerCase()).join("|");
const SUBJECT = `(?:i|you|he|she|it|we|they|there|${NAMES})`;
const SAID_ME = new RegExp(`\\b(?:said|says|say)\\s+(?:me|him|her|us|them)\\s+(?:that\\b|${SUBJECT}(?:'[a-z]+)?\\b)`);
const TOLD_THAT = /\btold\s+that\s+(?:i|you|he|she|it|we|they|there)\b|\btold\s+(?:i|he|she|we|they)\b/;
const SAID_WILL = new RegExp(`\\bsaid\\s+(?:that\\s+)?(?:${SUBJECT}\\s+(?:will|won't)\\b|(?:i|you|he|she|it|we|they)'ll\\b)`);

export function checkReportedForm(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const read = (file: string, id: string, where: string, text: string, model: boolean) => {
    for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
      const s = sentence.replace(/[’]/g, "'").toLowerCase();
      if (SAID_ME.test(s)) problems.push({ rule: SAID_ME_RULE, file, id, message: `${where} "${sentence.trim()}": say does not take a person before the clause. Use told + person ("He told me that he was tired") or said to + person ("He said to me that ...").` });
      if (TOLD_THAT.test(s)) problems.push({ rule: TOLD_THAT_RULE, file, id, message: `${where} "${sentence.trim()}": told needs the person who heard it ("He told me that he was tired"); with no person use said ("He said that he was tired").` });
      if (model && SAID_WILL.test(s)) problems.push({ rule: SAID_WILL_RULE, file, id, severity: "warning", message: `${where} "${sentence.trim()}": a report told later usually moves will back to would ("He said that he would come"). Keep will only when the future is still ahead and still true, and accept both forms.` });
    }
  };
  for (const [vid] of ctx.taughtIn) {
    const entry = ctx.bank.get(vid);
    entry?.item.examples.forEach((ex, i) => read(entry.file, vid, `examples[${i}]`, ex.en, true));
  }
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue; // a card shows the wrong form on purpose (✗)
        for (const f of checkedEnglish(ex)) {
          if (f.drill || f.bilingual) continue;
          read(file, ex.id, f.field, f.text, !isExtraAccept(ex, f.field));
        }
      }
    }
  }
  return problems;
}

const norm = (s: string) => canonicalAnswer(normalizeAnswer(s));
const OBJECT = `(?:me|him|her|us|them|you|${NAMES}|(?:the|my|your|his|her|our|their)\\s+[a-z]+)`;
const HEAD = new RegExp(`\\b(said(?:\\s+to\\s+${OBJECT})?|told\\s+${OBJECT})\\s+`, "gi");

/** The other form of a reported statement: with that dropped, or with that added after said / said to + person / told + person. */
export function thatVariants(sentence: string, finite: ReadonlySet<string>): string[] {
  if (!hasReportedStatement(sentence, finite)) return [];
  const out: string[] = [];
  for (const m of sentence.matchAll(HEAD)) {
    const at = m.index! + m[0].length;
    const rest = sentence.slice(at);
    const variant = /^that\s+/i.test(rest) ? sentence.slice(0, at) + rest.replace(/^that\s+/i, "") : `${sentence.slice(0, at)}that ${rest}`;
    if (hasReportedStatement(variant, finite) && norm(variant) !== norm(sentence)) out.push(variant);
  }
  return out;
}

const TOLD_PERSON = new RegExp(`\\btold\\s+(me|him|her|us|them|you|${NAMES})\\b`, "i");
/** told + person -> said to + person (both are right for a Thai บอก ... ว่า). */
export function saidToVariants(sentence: string, finite: ReadonlySet<string>): string[] {
  const m = TOLD_PERSON.exec(sentence);
  if (!m || !hasReportedStatement(sentence, finite)) return [];
  const v = sentence.slice(0, m.index) + `said to ${m[1]}` + sentence.slice(m.index + m[0].length);
  return hasReportedStatement(v, finite) ? [v] : [];
}
/** "Yesterday X said ..." -> "X said yesterday ...", asked for only when the Thai puts เมื่อวาน after บอก (แนนบอกเมื่อวานว่า ...). */
export function yesterdayOrderVariants(sentence: string, th: string): string[] {
  if (!/บอก(?:ฉัน|เขา|เธอ|เรา)?\s*เมื่อวาน/.test(th)) return [];
  const m = /^yesterday\s+(.+?)\s+(said|told\s+\S+|said\s+to\s+\S+)\s+/i.exec(sentence);
  if (!m) return [];
  const who = m[1].charAt(0).toUpperCase() + m[1].slice(1);
  return [`${who} ${m[2]} yesterday ${sentence.slice(m[0].length)}`];
}

export function checkReportedThatAccept(ctx: RuleContext): Problem[] {
  const finite = grammarGates(ctx).get("said / told + clause (reported statement)")?.verbs ?? new Set<string>();
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const accepted = new Set(ex.accept.map(norm));
        const missing: string[] = [];
        for (const a of ex.accept) for (const v of [...thatVariants(a, finite), ...saidToVariants(a, finite), ...yesterdayOrderVariants(a, ex.th)]) if (!accepted.has(norm(v)) && !missing.some((m) => norm(m) === norm(v))) missing.push(v);
        if (missing.length === 0) continue;
        problems.push({
          rule: REPORTED_THAT_ACCEPT_RULE, file, id: ex.id,
          message: `accept has a reported statement but not all its other correct forms (with / without that, said to + person for told + person, X said yesterday when the Thai puts the time after บอก): add ${missing.map((m) => `"${m}"`).join(", ")}. "He said (that) he would come" and "She told me (that) ..." are both right; the grader does not add or drop words.`,
        });
      }
    }
  }
  return problems;
}
