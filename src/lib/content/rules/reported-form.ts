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
//  "reported-question-order" (ERROR) a reported or indirect question in question word order: asked (+ person) + where / when / why / how (much ...) /
//                                   what time + an auxiliary or be + a subject ("She asked where was the station", "asked me where did I live"), who / what /
//                                   which + do / a modal + a subject or + be + a pronoun ("asked what did I want", "asked who was he"), if / whether + an
//                                   auxiliary + a subject ("asked if was he ready"), and the same after Do you know / Can you tell me / I wonder / I don't know
//                                   ("Do you know where is the bank?"). A question word that is the subject ("asked who was at the door", "asked what was wrong",
//                                   "asked which bus was the right one") is right and not read.
//  "reported-command-form"   (ERROR) told / asked + person + don't ("told me don't run"), said + person + to ("said me to rest"), said to + person + to,
//                                   asked / told to + person ("asked to me"), told / asked + person + not + verb ("told me not eat") and to don't.
//  "if-whether-accept"       (ERROR) a translate_th_en accept with a reported or indirect yes / no question (asked (me) if, know if, wonder if, tell me if)
//                                   must accept it with whether too, and the other way round (both are right; the grader does not swap words).
// Not checked: a time or place word that was not shifted ("He said he would come tomorrow", told days later): whether the report is later and elsewhere
// is in the story, not in the sentence (docs/FINDINGS.md week 42).
import { canonicalAnswer } from "@/lib/answers/equivalents";
import { normalizeAnswer } from "@/lib/answers/normalize";
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish, grammarGates, hasReportedStatement, INDIRECT_INTRO, isExtraAccept, SHIFTED_TIME, SPEECH_OBJECT } from "./grammar-not-yet";

export const SAID_ME_RULE = "said-me";
export const TOLD_THAT_RULE = "told-that";
export const SAID_WILL_RULE = "said-will";
export const REPORTED_THAT_ACCEPT_RULE = "reported-that-accept";
export const REPORTED_SAME_DAY_SHIFT_RULE = "reported-same-day-shift";
export const REPORTED_QUESTION_ORDER_RULE = "reported-question-order";
export const REPORTED_COMMAND_FORM_RULE = "reported-command-form";
export const IF_WHETHER_ACCEPT_RULE = "if-whether-accept";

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

/** A word that puts the report on another day than the one it is told on. */
const OTHER_DAY = /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|yesterday|ago|last\s+(?:week|month|year|night|weekend|time)|weekend|january|february|march|april|may|june|july|august|september|october|november|december)\b/i;

/**
 * "reported-same-day-shift" (WARNING): a reported statement with the next day / that day / the following day when nothing else in the same exercise
 * (its learner-facing English) names another day. A report told the same day keeps tomorrow / today (the card of day 289); the reviewer of PR 114
 * found three such lines. Only texts of two sentences or more are read (a dialogue, a story, a sample answer): a lone drill line has no story to
 * place it in. Grammar cards are not read (they teach the shift with their own examples).
 */
export function checkReportedSameDayShift(ctx: RuleContext): Problem[] {
  const finite = grammarGates(ctx).get("said / told + clause (reported statement)")?.verbs ?? new Set<string>();
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        const fields = checkedEnglish(ex).filter((f) => !f.drill && !isExtraAccept(ex, f.field));
        const all = fields.map((f) => f.text).join(" ");
        if (OTHER_DAY.test(all) || ("th" in ex && typeof ex.th === "string" && /วันจันทร์|วันอังคาร|วันพุธ|วันพฤหัส|วันศุกร์|วันเสาร์|วันอาทิตย์|เมื่อวาน|ที่แล้ว/.test(ex.th))) continue;
        for (const f of fields) {
          const sentences = f.text.split(/(?<=[.!?])\s+|\n+/).filter((x) => x.trim());
          if (sentences.length < 2) continue; // a lone drill sentence (shadowing line, dictation, tiles) has no story to place it in
          const hit = sentences.find((s) => SHIFTED_TIME.test(s.toLowerCase()) && hasReportedStatement(s, finite));
          if (hit) { problems.push({ rule: REPORTED_SAME_DAY_SHIFT_RULE, file, id: ex.id, severity: "warning", message: `${f.field} "${hit.trim()}": the report moves the time word (the next day / that day), but nothing in this exercise says it is told on another day. Told the same day, keep tomorrow / today; told later, name the day (On Monday ..., Yesterday ...).` }); break; }
        }
      }
    }
  }
  return problems;
}

const Q_INTRO = `(?:\\basked(?:\\s+${SPEECH_OBJECT})?|${INDIRECT_INTRO})`;
const Q_AUX = "(?:is|are|am|was|were|do|does|did|can|could|will|would|has|have|had|should|must|might|may|isn't|aren't|wasn't|weren't|don't|doesn't|didn't|can't|couldn't|won't|wouldn't|hasn't|haven't|hadn't)";
const Q_DO_MODAL = "(?:do|does|did|can|could|will|would|has|have|had|should|must|might|may|don't|doesn't|didn't|can't|couldn't|won't|wouldn't)";
const Q_PRONOUN = `(?:i|you|he|she|it|we|they|${NAMES})`;
const Q_SUBJECT = `(?:${Q_PRONOUN}|(?:the|my|your|his|her|our|their|a|an|this|that)\\s+[a-z]+)`;
const QUESTION_ORDER = [
  new RegExp(`${Q_INTRO}\\s+(?:where|when|why|how(?:\\s+(?:much|many|long|far|old|often))?|what\\s+time)\\s+${Q_AUX}\\s+${Q_SUBJECT}\\b`),
  new RegExp(`${Q_INTRO}\\s+(?:who|what|which)\\s+${Q_DO_MODAL}\\s+${Q_SUBJECT}\\b`),
  new RegExp(`${Q_INTRO}\\s+(?:who|what)\\s+(?:is|are|was|were|isn't|aren't|wasn't|weren't)\\s+${Q_PRONOUN}\\b`),
  new RegExp(`${Q_INTRO}\\s+(?:if|whether)\\s+${Q_AUX}\\s+${Q_SUBJECT}\\b`),
];

/** The learner-facing English of every exercise (not grammar cards, which show the wrong form on purpose) and of vocab examples, sentence by sentence. */
function eachSentence(ctx: RuleContext, read: (file: string, id: string, where: string, sentence: string) => void) {
  const split = (file: string, id: string, where: string, text: string) => { for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) if (sentence.trim()) read(file, id, where, sentence); };
  for (const [vid] of ctx.taughtIn) {
    const entry = ctx.bank.get(vid);
    entry?.item.examples.forEach((ex, i) => split(entry.file, vid, `examples[${i}]`, ex.en));
  }
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) if (!f.drill && !f.bilingual) split(file, ex.id, f.field, f.text);
      }
    }
  }
}

export function checkReportedQuestionOrder(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  eachSentence(ctx, (file, id, where, sentence) => {
    const s = sentence.replace(/[’]/g, "'").toLowerCase();
    if (QUESTION_ORDER.some((re) => re.test(s))) problems.push({ rule: REPORTED_QUESTION_ORDER_RULE, file, id, message: `${where} "${sentence.trim()}": a reported or indirect question keeps the statement word order, subject before verb, with no do / did ("She asked where the station was", "He asked me where I lived", "Do you know where the bank is?", "She asked if I was ready").` });
  });
  return problems;
}

const C_OBJECT = SPEECH_OBJECT;
const COMMAND_FORM = [
  new RegExp(`\\b(?:told|asked)\\s+${C_OBJECT}\\s+(?:don't|do\\s+not)\\b`),
  new RegExp(`\\bsaid\\s+(?:me|him|her|us|them)\\s+(?:not\\s+)?to\\s+[a-z]`),
  new RegExp(`\\bsaid\\s+to\\s+${C_OBJECT}\\s+(?:not\\s+)?to\\s+[a-z]`),
  /\b(?:asked|told)\s+to\s+(?:me|him|her|us|them)\b/,
  new RegExp(`\\b(?:told|asked)\\s+${C_OBJECT}\\s+not\\s+(?!to\\b)[a-z]+`),
  new RegExp(`\\b(?:told|asked)\\s+${C_OBJECT}\\s+to\\s+(?:don't|do\\s+not)\\b`),
];

export function checkReportedCommandForm(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  eachSentence(ctx, (file, id, where, sentence) => {
    const s = sentence.replace(/[’]/g, "'").toLowerCase();
    if (COMMAND_FORM.some((re) => re.test(s))) problems.push({ rule: REPORTED_COMMAND_FORM_RULE, file, id, message: `${where} "${sentence.trim()}": a reported command is told / asked + person + to / not to + verb ("The doctor told me to rest", "She told me not to run", "He asked me to help"); say does not take a person + to, and don't / do not is not used after told / asked.` });
  });
  return problems;
}

const IF_WHETHER = new RegExp(`(\\basked(?:\\s+${SPEECH_OBJECT})?|\\bknow|\\bwonder|\\btell\\s+(?:me|us))\\s+(if|whether)\\b`, "gi");
/** The same sentence with if and whether swapped after asked / know / wonder / tell me. */
export function ifWhetherVariants(sentence: string): string[] {
  const out: string[] = [];
  for (const m of sentence.matchAll(IF_WHETHER)) {
    const at = m.index! + m[1].length;
    const rest = sentence.slice(at).replace(/^(\s+)(if|whether)\b/i, (_, sp: string, w: string) => `${sp}${w.toLowerCase() === "if" ? "whether" : "if"}`);
    out.push(sentence.slice(0, at) + rest);
  }
  return out;
}

export function checkIfWhetherAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const accepted = new Set(ex.accept.map(norm));
        const missing: string[] = [];
        for (const a of ex.accept) for (const v of ifWhetherVariants(a)) if (!accepted.has(norm(v)) && !missing.some((m) => norm(m) === norm(v))) missing.push(v);
        if (missing.length) problems.push({ rule: IF_WHETHER_ACCEPT_RULE, file, id: ex.id, message: `accept has a reported or indirect yes / no question with if or whether but not the other word: add ${missing.map((m) => `"${m}"`).join(", ")}. Both are right after asked / know / wonder / tell me; the grader does not swap words.` });
      }
    }
  }
  return problems;
}
