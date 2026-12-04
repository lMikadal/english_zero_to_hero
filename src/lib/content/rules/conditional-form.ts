// Rules for conditionals and time clauses (weeks 28-29: zero conditional 190, time clauses 191, first conditional and unless 197).
//  "conditional-form"     (ERROR) the classic mistakes of Thai learners, in every learner-facing English text and accepted answer
//                                 (grammar cards excepted: a card shows the mistake on purpose):
//                                   will / won't / 'll right after if / unless / when / before / after / until / as soon as + subject
//                                   ("If it will rain", "when I will arrive"); an indirect question ("I don't know when he will arrive",
//                                   "Ask Leo if he will play") and the question "When will you arrive?" are correct and not reported;
//                                   a negative inside the unless clause ("unless it does not rain": unless already means "if ... not").
//                                 NOT an error: "If you heat ice, it will melt" (will in the MAIN clause of a general fact).
//  "clause-order-accept"  (ERROR) a typed answer (translate_th_en accept, arrange_words answer / accept) with ONE if / unless / when / although /
//                                 while clause, or before / after + a clause, must be accepted in both clause orders ("I will stay home
//                                 if it rains" and "If it rains, I will stay home"): the grader does not reorder clauses. The reversed
//                                 answer may swap a name and its pronoun ("Leo was riding when he fell" / "When Leo fell, he was riding").
//                                 Never demanded: a fronted one / this / that pointing forward to a noun of the main clause ("If I had one,
//                                 I would ride a horse ..."): the noun goes first and "it" after ("If I had a horse, I would ride it ...");
//                                 a leading time / place phrase ("Last night", "Tomorrow", "At night") stays first, never moved to the end.
//                                 Not checked: sentences with so / because / but, indirect questions, a fronted clause written
//                                 without its comma (the split point is unknown; its partner in the other order is checked instead).
//  "zero-when-accept"     (ERROR) a translation whose Thai is ถ้า ... ก็ ... (a general truth, a habit, a rule) and whose model answer is
//                                 If + present, present (no will / going to) must also accept the When form in both clause orders
//                                 (docs/CURRICULUM.md, writing note of weeks 28-29). will in the main clause stays a manual extra.
//  "unless-if-not-accept" (ERROR) a translation that accepts "unless" must also accept "if ... not" (Thai ถ้าไม่ / เว้นแต่ allows both).
import { canonicalAnswer, isParticipleLike } from "@/lib/answers/equivalents";
import { BASE_LIKE_PARTICIPLES } from "./lexicon";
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
const NP_DETERMINERS = new Set(["the", "a", "an", "my", "your", "his", "her", "its", "our", "their", "this", "that", "these", "those", "some", "any"]);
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

// 'd before a past participle is had ("if she'd taken", the past perfect and the third conditional, weeks 40 and 46); before a base verb it is would
const expandModals = (s: string) => s
  .replace(/\b([A-Za-z]+)['’]d\s+(?:(?:already|never|just|not)\s+)?([A-Za-z]+)\b/g, (m: string, who: string, w: string) => (isParticipleLike(w.toLowerCase()) && !BASE_LIKE_PARTICIPLES.has(w.toLowerCase()) && w.toLowerCase() !== "been" ? m.replace(/['’]d\b/, " had") : m))
  .replace(/\b([A-Za-z]+)['’]d\b(?!\s+(?:been|better)\b)/g, "$1 would").replace(/\b([A-Za-z]+)['’]ll\b/g, "$1 will");
const norm = (s: string) => canonicalAnswer(normalizeAnswer(expandModals(s)));
const CONJ = new Set(["if", "unless", "when", "while", "before", "after", "although"]); // although since week 44
const CLAUSE_OPENERS = new Set([...SUBJECT_PRONOUNS, ...NAMES, "the", "my", "your", "his", "her", "our", "their", "a", "an", "this", "that", "there"]);
// a past time word may come between the verb (+ pronoun) and if / when ("asked me yesterday if ..."), and after ask a name or the / my + noun too
// ("asked the nurse today if ..."; week 43); "tell my teacher if it happens" stays a condition
const INDIRECT_TIME = String.raw`(?:(?:yesterday|today|last\s+(?:week|month|night|year)|this\s+(?:morning|afternoon|week))\s+)?`;
const INDIRECT = new RegExp(String.raw`\b(?:know|knows|knew|tell|tells|told|ask|asks|asked|wonder|wonders|sure|remember|remembers|say|says|said|see|idea|about)\s+(?:(?:me|him|her|us|them|you)\s+)?${INDIRECT_TIME}(?:when|if)\b|\b(?:ask|asks|asked)\s+(?:(?:${PROPER_NAMES.map((n) => n.toLowerCase()).join("|")}|(?:the|my|your|his|her|our|their)\s+[a-z]+)\s+)?${INDIRECT_TIME}(?:when|if)\b`);
const OTHER_CONNECTOR = /\b(?:so|because|but)\b/;
const SUBJECT_OF: Readonly<Record<string, string>> = { he: "he", she: "she", it: "it", they: "they", him: "he", her: "she", them: "they" };
const OBJECT_OF: Readonly<Record<string, string>> = { he: "him", she: "her", it: "it", they: "them" };
const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
const low = (w: string) => (w === "I" || NAMES.has(w.toLowerCase()) ? w : w[0].toLowerCase() + w.slice(1));

/** Determiners that open a noun phrase a pronoun of the other clause can stand for ("a horse", "my bike", "the old boat"). */
const NP_DETS = new Set(["a", "an", "the", "my", "your", "his", "her", "our", "their", "this", "that"]);
/** Words that never end such a noun phrase (prepositions, adverbs, determiners): "a horse to", "my bike every" are not noun phrases. */
const NP_STOP = new Set([...NP_DETS, "to", "at", "in", "on", "for", "with", "from", "of", "by", "into", "about", "and", "or", "home", "today", "tonight", "there", "here", "now", "again", "too",
  "very", "every", "last", "next", "yesterday", "tomorrow", "back", "up", "down", "out", "away", "not", "is", "are", "am", "was", "were", "will", "would", "can", "could", "had", "has", "have"]);
/** it + these is the weather or the time ("if it rains", "when it is late"), not a pronoun for a noun of the other clause. */
const DAY_WORD = "(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|morning|afternoon|evening|night|the\\s+weekend)";
const WEATHER_VERB = "(?:rain|rains|rained|raining|snow|snows|snowed|snowing)";
const DUMMY_IT = new RegExp(`^it\\s+(?:(?:does|did|will|would)\\s+not\\s+|(?:doesn't|didn't|won't|wouldn't)\\s+|(?:starts|started|begins|began|stops|stopped)\\s+(?:to\\s+)?)?${WEATHER_VERB}\\b|^it(?:\\s+(?:is|was|gets|got)|'s)\\s+(?:not\\s+)?(?:raining|snowing|cold|hot|warm|cool|sunny|rainy|windy|cloudy|dark|light|late|early|time|nice|fine|wet|dry|noisy|quiet|midnight|noon|${DAY_WORD}|better|easier|hard|difficult|easy|important)\\b`);
/** After these verbs an indefinite noun comes back as "one" ("if I had a horse" / "if I had one"), elsewhere as "it" ("if you feed a pet" / "if you feed it"). */
const ONE_AFTER = new Set(["have", "has", "had", "need", "needs", "want", "wants", "buy", "buys", "bought", "get", "gets", "got", "find", "finds", "found", "see", "sees", "saw"]);
const OBJECT_PRONOUNS = new Set(["me", "you", "him", "her", "us", "them"]);

/**
 * In `sub` (the clause that will move to the front), a pronoun that may stand for a thing named in the main clause: one, it, this / that
 * (alone or + one). `drop` is true for one, this / that one and a final this / that: "If I had one, I would ride a horse to school" says something else, so the
 * plain reversal is never offered. A subject "it" of the weather or the time ("if it rains") is not one.
 */
function thingPronoun(sub: readonly string[]): { at: number; len: number; drop: boolean } | null {
  const w = sub.map((t) => t.toLowerCase().replace(/[’]/g, "'"));
  for (let k = 0; k < w.length; k++) {
    if (w[k] === "one" && k > 0 && (w[k - 1] === "this" || w[k - 1] === "that")) continue;
    if (w[k] === "one" && !(k > 0 && /^(?:a|the|every|no|any|each|which)$/.test(w[k - 1]))) return { at: k, len: 1, drop: true };
    if ((w[k] === "this" || w[k] === "that") && w[k + 1] === "one") return { at: k, len: 2, drop: true };
    // only a sentence-final this / that: "if Leo says that is OK" is a reported clause, not a pronoun for the main clause's noun
    if ((w[k] === "this" || w[k] === "that") && k === w.length - 1 && k > 0) return { at: k, len: 1, drop: true };
    if (w[k] === "it" && !DUMMY_IT.test(w.slice(k).join(" "))) return { at: k, len: 1, drop: false };
  }
  return null;
}

/** The noun phrases of `main` a thing pronoun can stand for (determiner + 1 or 2 words), longest first: [start, length]. */
function thingPhrases(main: readonly string[], finite: ReadonlySet<string>): [number, number][] {
  const w = main.map((t) => t.toLowerCase().replace(/[’]/g, "'"));
  const out: [number, number][] = [];
  for (let j = 0; j < w.length; j++) {
    if (!NP_DETS.has(w[j])) continue;
    for (const m of [2, 1]) {
      const words = w.slice(j + 1, j + 1 + m);
      if (words.length === m && words.every((x) => !NP_STOP.has(x) && !finite.has(x) && !SUBJECT_PRONOUNS.has(x))) out.push([j, m + 1]);
    }
  }
  return out;
}

/** Subjects (besides CLAUSE_OPENERS and capitalised names) that start the clause after a leading time phrase ("Yesterday everyone had left ..."). */
const LEAD_SUBJECTS = new Set(["everyone", "everybody", "someone", "somebody", "nobody", "people", "these", "those", "some", "all", "many", "both"]);
/** "Last night", "On Monday", "At the weekend", "In the morning", "Every day", "Then" ...: a time or place phrase before the whole sentence. */
const LEADING_ADVERBIAL = new RegExp(`^(?:${[
  "(?:last|this|next)\\s+(?:night|week|month|year|weekend|summer|winter|spring|autumn|morning|afternoon|evening|monday|tuesday|wednesday|thursday|friday|saturday|sunday)",
  "(?:yesterday|tomorrow)(?:\\s+(?:morning|afternoon|evening))?", "today", "tonight",
  "on\\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?(?:\\s+(?:morning|afternoon|evening|night))?", "on\\s+the\\s+weekend",
  "at\\s+(?:the\\s+weekend|weekends|night|home|school|work|lunchtime)", "in\\s+the\\s+(?:morning|afternoon|evening|end|summer|winter)", "in\\s+(?:summer|winter|spring|autumn|\\d{4})",
  "every\\s+(?:day|week|month|year|morning|afternoon|evening|night|weekend|summer|winter|monday|tuesday|wednesday|thursday|friday|saturday|sunday)",
  "one\\s+day", "(?:a\\s+(?:few|week|year|month)|two|three|four|five|ten|\\d+)\\s+(?:days?|weeks?|months?|years?)\\s+ago", "first", "then", "later", "after\\s+that", "soon",
].join("|")})(?=,?\\s)`);

/**
 * The other clause order(s) of `raw`, or [] when `raw` is not one main clause + one reversible clause. The first is the one the
 * message suggests. A noun phrase may move to the fronted clause and its pronoun to the main clause, as a speaker does ("Ice melts
 * if you heat it" / "If you heat ice, it melts"; "Leo was riding when he fell" / "When Leo fell, he was riding"; "I'd ride a horse
 * to school if I had one" / "If I had a horse, I would ride it to school": never "If I had one, I would ride a horse ...").
 * A leading time or place phrase stays first ("Last night the boat had sunk before they arrived" / "Last night, before they
 * arrived, the boat had sunk"), never moved to the end of the sentence; it may also close the clause that comes first in the
 * reversed order ("Before they arrived last night, the boat had sunk"), which is accepted but not suggested.
 */
export function reversedClauseOrders(raw: string, finite: ReadonlySet<string>): string[] {
  const s = raw.trim().replace(/[.!?]+$/, "");
  const lead = LEADING_ADVERBIAL.exec(s.toLowerCase());
  const rest = lead ? s.slice(lead[0].length).replace(/^,?\s+/, "") : "";
  // a leading phrase only when a clause starts after it: in "This morning was cold when ..." the time phrase is the subject
  const next = rest.split(/\s+/)[0] ?? "";
  if (!lead || !(CONJ.has(next.toLowerCase()) || CLAUSE_OPENERS.has(next.toLowerCase()) || LEAD_SUBJECTS.has(next.toLowerCase()) || /^[A-Z]/.test(next))) return reverseClauses(s, finite);
  const adverbial = s.slice(0, lead[0].length);
  const fronted = CONJ.has(rest.split(/\s+/)[0].toLowerCase());
  const lowFirst = (v: string) => { const [w, ...more] = v.split(" "); return [CONJ.has(w.toLowerCase()) ? w.toLowerCase() : low(w), ...more].join(" "); };
  const reversed = reverseClauses(rest, finite);
  // also accepted, never suggested first: the phrase at the end of the clause that is now last, which a speaker also says
  // ("If it is sunny tomorrow, we will go" for "Tomorrow we will go if it is sunny"; "We will stay home if it rains tomorrow")
  const tail = adverbial[0].toLowerCase() + adverbial.slice(1);
  const kept = reversed.map((v) => (fronted ? `${adverbial} ${lowFirst(v)}` : `${adverbial}, ${lowFirst(v)}`));
  const moved = reversed.map((v) => (fronted ? `${v} ${tail}` : v.replace(",", ` ${tail},`)));
  return [...kept, ...moved];
}

function reverseClauses(s: string, finite: ReadonlySet<string>): string[] {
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
    // "Turning off the gas after you cook is essential": the clause sits inside a verb-ing subject (week 45, It is + adjective + to)
    if (/ing$/i.test(main[0]) && sub.slice(1).some((w) => /^(?:is|are|was|were)$/i.test(w))) return [];
    const plain = `${conj} ${sub.join(" ")}, ${[low(main[0]), ...main.slice(1)].join(" ")}`;
    // a pronoun for a THING of the main clause (one, it, this, that): the noun goes to the fronted clause, "it" stays in the main clause
    const thing = thingPronoun(sub);
    const things: string[] = [];
    if (thing) {
      for (const [j, len] of thingPhrases(main, finite)) {
        const np = main.slice(j, j + len).map((t, x) => (x === 0 ? low(t) : t));
        const indefinite = /^(?:a|an)$/i.test(np[0]);
        if (OBJECT_PRONOUNS.has((main[j - 1] ?? "").toLowerCase())) continue; // "I can lend you it": not English
        for (const pro of indefinite && thing.drop ? ["it", "one"] : ["it"]) {
          const newMain = [...main.slice(0, j), pro, ...main.slice(j + len)];
          things.push(`${conj} ${[...sub.slice(0, thing.at), ...np, ...sub.slice(thing.at + thing.len)].join(" ")}, ${[low(newMain[0]), ...newMain.slice(1)].join(" ")}`);
        }
      }
    }
    // one / this one / that one: the plain reversal says something else, so only the noun-first forms count. "it" may mean
    // something else than the main clause's noun ("I will call a doctor if it hurts"), so the plain reversal stays first.
    const out = thing?.drop && things.length > 0 ? things : [plain, ...things];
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
    return [...new Set(out)];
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
          // never a lone determiner or the middle of a noun phrase ("The would have ... if she officer ...", week 46)
          if (NP_DETERMINERS.has(np[np.length - 1].toLowerCase()) || (k > 0 && NP_DETERMINERS.has(sub[k - 1].toLowerCase()))) continue;
          if (np.some((w) => /n't$|^(?:had|has|have|was|were|is|are|would|will|did|does|do)$/i.test(w))) continue; // a noun phrase has no verb in it
          const npCap = [cap(np[0]), ...np.slice(1)];
          // the subject of the fronted clause, when it is a name or a noun phrase (not a pronoun), is what a speaker moves
          // a name is what a speaker moves; with a common noun ("the officer ..., she ...") the pronoun may be someone else, so the plain reversal comes first
          const natural = k === 0 && !SUBJECT_PRONOUNS.has(np[0].toLowerCase()) && /^(he|she|it|they)$/.test(pronoun) && (NAMES.has(np[0].toLowerCase()) || /^(it|they)$/.test(pronoun));
          for (const r of rests) (natural ? preferred : other).push(`${r.joinNoun(npCap)} ${conj} ${[...sub.slice(0, k), k === 0 ? pronoun : OBJECT_OF[pronoun], ...sub.slice(k + n)].join(" ")}`.replace(/\s+/g, " "));
        }
      }
    }
    // the first variant is the one the message suggests: a name-first sentence beats the plain reversal ("He's tired if Leo …" is wrong English)
    // "If I had a horse, I'd ride it to school": the noun comes back to the main clause and the fronted clause keeps "one" (or "it" after
    // the / my ...): "I would ride a horse to school if I had one", "I will fix my bike if it breaks"
    const things: string[] = [];
    const it = main.findIndex((w) => w.toLowerCase() === "it");
    if (it >= 0 && !DUMMY_IT.test(main.slice(it).join(" ").toLowerCase())) {
      for (const [j, len] of thingPhrases(sub, finite)) {
        const np = sub.slice(j, j + len);
        const newMain = [...main.slice(0, it), ...np, ...main.slice(it + 1)];
        const newSub = [...sub.slice(0, j), /^(?:a|an)$/i.test(np[0]) && ONE_AFTER.has((sub[j - 1] ?? "").toLowerCase()) ? "one" : "it", ...sub.slice(j + len)];
        things.push(`${cap(newMain[0])} ${newMain.slice(1).join(" ")} ${conj} ${newSub.join(" ")}`);
      }
    }
    return [...new Set([...things, ...preferred, plain, ...other])];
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

