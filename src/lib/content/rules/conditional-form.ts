// Rules for conditionals and time clauses (weeks 28-29: zero conditional 190, time clauses 191, first conditional and unless 197).
//  "conditional-form"     (ERROR) the classic mistakes of Thai learners, in every learner-facing English text and accepted answer
//                                 (grammar cards excepted: a card shows the mistake on purpose):
//                                   will / won't / 'll right after if / unless / when / before / after / until / as soon as + subject
//                                   ("If it will rain", "when I will arrive"); an indirect question ("I don't know when he will arrive",
//                                   "Ask Leo if he will play") and the question "When will you arrive?" are correct and not reported;
//                                   a negative inside the unless clause ("unless it does not rain": unless already means "if ... not").
//                                 NOT an error: "If you heat ice, it will melt" (will in the MAIN clause of a general fact).
//  "clause-order-accept"  (ERROR) a typed answer (translate_th_en accept, arrange_words answer / accept) with ONE if / unless / when /
//                                 while clause, or before / after + a clause, must be accepted in both clause orders ("I will stay home
//                                 if it rains" and "If it rains, I will stay home"): the grader does not reorder clauses. The reversed
//                                 answer may swap a name and its pronoun ("Leo was riding when he fell" / "When Leo fell, he was riding").
//                                 Not checked: sentences with so / because / but, indirect questions, a fronted clause written
//                                 without its comma (the split point is unknown; its partner in the other order is checked instead).
//  "zero-when-accept"     (ERROR) a translation whose Thai is ถ้า ... ก็ ... (a general truth, a habit, a rule) and whose model answer is
//                                 If + present, present (no will / going to) must also accept the When form in both clause orders
//                                 (docs/CURRICULUM.md, writing note of weeks 28-29). will in the main clause stays a manual extra.
//  "unless-if-not-accept" (ERROR) a translation that accepts "unless" must also accept "if ... not" (Thai ถ้าไม่ / เว้นแต่ allows both).
import { canonicalAnswer } from "@/lib/answers/equivalents";
import { normalizeAnswer } from "@/lib/answers/normalize";
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { CLAUSE_SUBJECT, checkedEnglish, grammarGates, hasBeforeAfterClause, hasConditionIf } from "./grammar-not-yet";

export const CONDITIONAL_FORM_RULE = "conditional-form";
export const CLAUSE_ORDER_ACCEPT_RULE = "clause-order-accept";
export const UNLESS_IF_NOT_ACCEPT_RULE = "unless-if-not-accept";
export const ZERO_WHEN_ACCEPT_RULE = "zero-when-accept";

const NAMES = new Set(PROPER_NAMES.map((n) => n.toLowerCase()));
const SUBJECT_PRONOUNS = new Set(["i", "you", "he", "she", "it", "we", "they"]);
const INDIRECT_WHEN = /\b(?:know|knows|knew|tell|tells|told|ask|asks|asked|wonder|wonders|sure|remember|remembers|say|says|said|see|idea)\s+(?:(?:me|him|her|us|them|you)\s+)?when\b/;
const WILL_AFTER = (conj: string) => new RegExp(`\\b(?:${conj})\\s+(?:${CLAUSE_SUBJECT}\\s+(?:will|won't)\\b|(?:i|you|he|she|it|we|they)'ll\\b)`);
const WILL_IN_IF = WILL_AFTER("if");
const WILL_IN_OTHER = WILL_AFTER("unless|before|after|until|as\\s+soon\\s+as");
const WILL_IN_WHEN = WILL_AFTER("when");
const NEGATIVE = (w: string) => w === "not" || w === "never" || w === "no" || w.endsWith("n't");

/** The words of the unless clause: up to the comma, or (no comma) up to the subject of the main clause. */
function unlessClause(sentence: string): string[] {
  const after = sentence.slice(sentence.search(/\bunless\b/) + "unless".length);
  const comma = after.indexOf(",");
  const words = (comma >= 0 ? after.slice(0, comma) : after).split(/[^a-z']+/).filter(Boolean);
  if (comma >= 0) return words;
  const next = words.findIndex((w, i) => i >= 2 && (SUBJECT_PRONOUNS.has(w) || NAMES.has(w)));
  return next >= 0 ? words.slice(0, next) : words;
}

export function conditionalFormProblems(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/(?<=[.!?])\s+|\n+/)) {
    const s = raw.replace(/[’]/g, "'").toLowerCase();
    const willInIf = (WILL_IN_IF.test(s) && hasConditionIf(s)) || WILL_IN_OTHER.test(s);
    const willInWhen = WILL_IN_WHEN.test(s) && !INDIRECT_WHEN.test(s);
    if (willInIf || willInWhen) out.push(`"${raw.trim()}": after if / unless / when / before / after the verb stays in the PRESENT although the time is the future ("If it rains, I will stay home", "I will call you when I arrive"), never "if it will rain" / "when I will arrive".`);
    else if (/\bunless\b/.test(s) && unlessClause(s).some(NEGATIVE)) out.push(`"${raw.trim()}": "unless" already means "if ... not", so its clause takes no negative ("unless it rains" = "if it does not rain"), never "unless it does not rain".`);
  }
  return out;
}

export function checkConditionalForm(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) for (const message of conditionalFormProblems(f.text)) problems.push({ rule: CONDITIONAL_FORM_RULE, file, id: ex.id, message: `${f.field} ${message}` });
      }
    }
  }
  return problems;
}

const expandModals = (s: string) => s.replace(/\b([A-Za-z]+)['’]d\b(?!\s+(?:been|better)\b)/g, "$1 would").replace(/\b([A-Za-z]+)['’]ll\b/g, "$1 will");
const norm = (s: string) => canonicalAnswer(normalizeAnswer(expandModals(s)));
const CONJ = new Set(["if", "unless", "when", "while", "before", "after"]);
const CLAUSE_OPENERS = new Set([...SUBJECT_PRONOUNS, ...NAMES, "the", "my", "your", "his", "her", "our", "their", "a", "an", "this", "that", "there"]);
const INDIRECT = /\b(?:know|knows|knew|tell|tells|told|ask|asks|asked|wonder|wonders|sure|remember|remembers|say|says|said|see|idea|about)\s+(?:(?:me|him|her|us|them|you)\s+)?(?:when|if)\b/;
const OTHER_CONNECTOR = /\b(?:so|because|but)\b/;
const SUBJECT_OF: Readonly<Record<string, string>> = { he: "he", she: "she", it: "it", they: "they", him: "he", her: "she", them: "they" };
const OBJECT_OF: Readonly<Record<string, string>> = { he: "him", she: "her", it: "it", they: "them" };
const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
const low = (w: string) => (w === "I" || NAMES.has(w.toLowerCase()) ? w : w[0].toLowerCase() + w.slice(1));

/**
 * The other clause order(s) of `raw`, or [] when `raw` is not one main clause + one reversible clause. The first is the plain reversal;
 * the others move the noun phrase to the first clause and the pronoun to the second, as a speaker does ("Ice melts if you heat it" /
 * "If you heat ice, it melts"; "Leo was riding when he fell" / "When Leo fell, he was riding"). The noun phrase is tried as 1 and 2 words.
 */
export function reversedClauseOrders(raw: string, finite: ReadonlySet<string>): string[] {
  const s = raw.trim().replace(/[.!?]+$/, "");
  const lower = s.replace(/[’]/g, "'").toLowerCase();
  if (INDIRECT.test(lower) || OTHER_CONNECTOR.test(lower)) return [];
  // "he'd fly" / "I'll call": read as "he would fly" / "I will call", so a noun and its pronoun can still change places ("Leo would fly anywhere if he had a plane")
  const tokens = expandModals(s).split(/\s+/);
  const words = tokens.map((t) => t.replace(/,/g, "").toLowerCase());
  const at = words.flatMap((w, i) => {
    if (!CONJ.has(w) || !CLAUSE_OPENERS.has(words[i + 1] ?? "")) return [];
    if ((w === "before" || w === "after") && !hasBeforeAfterClause(words.slice(i).join(" "), finite)) return [];
    return [i];
  });
  if (at.length !== 1) return [];
  const i = at[0];
  const clean = (ts: string[]) => ts.map((t) => t.replace(/,/g, ""));
  if (i >= 2) {
    const main = clean(tokens.slice(0, i)), sub = clean(tokens.slice(i + 1)), conj = cap(words[i]);
    if (sub.length < 2) return [];
    const out = [`${conj} ${sub.join(" ")}, ${[low(main[0]), ...main.slice(1)].join(" ")}`];
    const p = sub.findIndex((w) => SUBJECT_OF[w.toLowerCase()] !== undefined);
    if (p >= 0) {
      const pro = SUBJECT_OF[sub[p].toLowerCase()];
      for (const n of [1, 2, 3]) {
        if (main.length <= n) continue;
        const np = [low(main[0]), ...main.slice(1, n)];
        out.push(`${conj} ${[...sub.slice(0, p), ...np, ...sub.slice(p + 1)].join(" ")}, ${pro} ${main.slice(n).join(" ")}`);
      }
      // "Leo's tired if he …": the name and its verb are one token ("If Leo goes …, he's tired" / "he is tired")
      const named = /^(.+)'s$/.exec(main[0].replace(/[’]/g, "'"));
      if (named && NAMES.has(named[1].toLowerCase())) {
        const front = `${conj} ${[...sub.slice(0, p), named[1], ...sub.slice(p + 1)].join(" ")},`;
        out.push(`${front} ${pro}'s ${main.slice(1).join(" ")}`, `${front} ${pro} is ${main.slice(1).join(" ")}`);
      }
    }
    return out;
  }
  if (i === 0) {
    const comma = tokens.findIndex((t) => t.endsWith(","));
    if (comma < 1 || comma === tokens.length - 1) return [];
    const sub = clean(tokens.slice(1, comma + 1)), main = clean(tokens.slice(comma + 1)), conj = words[0];
    const plain = `${cap(main[0])} ${main.slice(1).join(" ")} ${conj} ${sub.join(" ")}`.replace(/\s+/g, " ");
    // "he's tired" / "they're sorry": the pronoun and its verb are one token; split them so the name can take the pronoun's place
    // ("If Leo goes to bed late, he's tired" / "Leo's tired if he goes to bed late" or "Leo is tired if …")
    const contracted = /^(i|you|he|she|it|we|they)'(s|re|m)$/.exec(main[0].toLowerCase().replace(/[’]/g, "'"));
    const pronoun = contracted ? contracted[1] : main[0].toLowerCase();
    const BE: Record<string, string> = { s: "is", re: "are", m: "am" };
    const rests: { joinNoun: (np: string[]) => string }[] = contracted
      ? [
          { joinNoun: (np) => `${np.join(" ")} ${BE[contracted[2]]} ${main.slice(1).join(" ")}` },
          ...(contracted[2] === "s" ? [{ joinNoun: (np: string[]) => `${np.join(" ")}'s ${main.slice(1).join(" ")}` }] : []),
        ]
      : [{ joinNoun: (np) => `${np.join(" ")} ${main.slice(1).join(" ")}` }];
    const preferred: string[] = [], other: string[] = [];
    if (OBJECT_OF[pronoun] !== undefined) {
      for (let k = 0; k < sub.length; k++) {
        for (const n of [1, 2, 3]) {
          if (k + n > sub.length) continue;
          const np = sub.slice(k, k + n);
          const npCap = [cap(np[0]), ...np.slice(1)];
          // the subject of the fronted clause, when it is a name or a noun phrase (not a pronoun), is what a speaker moves
          const natural = k === 0 && !SUBJECT_PRONOUNS.has(np[0].toLowerCase()) && /^(he|she|it|they)$/.test(pronoun);
          for (const r of rests) (natural ? preferred : other).push(`${r.joinNoun(npCap)} ${conj} ${[...sub.slice(0, k), k === 0 ? pronoun : OBJECT_OF[pronoun], ...sub.slice(k + n)].join(" ")}`.replace(/\s+/g, " "));
        }
      }
    }
    // the first variant is the one the message suggests: a name-first sentence beats the plain reversal ("He's tired if Leo …" is wrong English)
    return [...preferred, plain, ...other];
  }
  return [];
}

export function checkClauseOrderAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const finite = grammarGates(ctx).get("when / before / after + clause (time clause)")?.verbs ?? new Set<string>();
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        const answers = ex.type === "translate_th_en" ? ex.accept : ex.type === "arrange_words" ? [ex.answer, ...(ex.accept ?? [])] : [];
        if (answers.length === 0) continue;
        const accepted = new Set(answers.map(norm));
        const asked = new Set<string>();
        for (const a of answers) {
          const variants = reversedClauseOrders(a, finite);
          if (variants.length === 0 || variants.some((v) => accepted.has(norm(v))) || asked.has(norm(variants[0]))) continue;
          asked.add(norm(variants[0]));
          problems.push({
            rule: CLAUSE_ORDER_ACCEPT_RULE, file, id: ex.id,
            message: `"${a}" is accepted but the same sentence in the other clause order is not, so a learner who types "${variants[0]}" is marked wrong (the grader does not reorder clauses). Add ${variants.slice(0, 2).map((v) => `"${v}"`).join(" or ")} to accept (a noun and its pronoun may change places).`,
          });
        }
      }
    }
  }
  return problems;
}

export function checkUnlessIfNotAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const answers = ex.accept.map(norm);
        if (!answers.some((a) => /\bunless\b/.test(a))) continue;
        if (answers.some((a) => /\bif\b/.test(a) && /\b(?:not|never|no)\b/.test(a))) continue;
        problems.push({
          rule: UNLESS_IF_NOT_ACCEPT_RULE, file, id: ex.id,
          message: `accept has an answer with "unless" but none with "if ... not". Thai ถ้าไม่ / เว้นแต่ can be said both ways ("We will go unless it rains" = "We will go if it does not rain"): add the "if ... not" answer in both clause orders.`,
        });
      }
    }
  }
  return problems;
}

export function checkZeroWhenAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en" || !/ถ้า.*ก็/.test(ex.th)) continue;
        const answers = ex.accept.map((a) => a.replace(/[’]/g, "'").toLowerCase().trim());
        if (!/^if\s/.test(answers[0]) || /\b(?:will|won't|would|wouldn't|could|couldn't)\b|'(?:ll|d)\b|\bgoing\s+to\b/.test(answers[0])) continue; // a first or second conditional is not a general truth
        const front = answers.some((a) => /^when\s/.test(a)), back = answers.some((a) => !/^when\s/.test(a) && /\swhen\s/.test(a));
        if (front && back) continue;
        problems.push({
          rule: ZERO_WHEN_ACCEPT_RULE, file, id: ex.id,
          message: `th "${ex.th}" is a general truth (ถ้า ... ก็ ...) and the model answer "${ex.accept[0]}" is If + present, present, but accept has no answer with "when" ${front ? "after the main clause" : back ? "at the start" : "in either clause order"}. A zero conditional can be said with when: add "When ..., ..." and "... when ...".`,
        });
      }
    }
  }
  return problems;
}

