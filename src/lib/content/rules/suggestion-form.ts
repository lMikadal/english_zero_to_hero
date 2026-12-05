// Rules for the week-50 structures of phase 4 (suggestions 344: Shall we / Let's / Why don't we / How about; question tags 345; the structures
// themselves are grammar-not-yet gates). Read in every learner-facing English text and accepted answer; grammar cards are skipped (they show the
// wrong form on purpose).
//  "how-about-form"     (ERROR)   How about + to + verb or a base verb ("How about to go?", "How about go to the beach?"): How about takes verb-ing or
//                                 a noun ("How about going to the beach?", "How about lunch?"). A base verb that is also a noun of the bank ("How about
//                                 a play?") is not read.
//  "lets-form"          (ERROR)   Let's + to / verb-ing ("Let's to go", "Let's going"): Let's takes the base verb ("Let's go").
//  "why-dont-we-form"   (ERROR)   Why don't we / you + to / verb-ing ("Why don't we to go?"): the suggestion takes the base verb.
//  "suggestion-accept"  (ERROR)   a translate_th_en accept with one suggestion (Shall we + verb?, Let's + verb, Why don't we + verb?, How about + verb-ing?)
//                                 must accept the other three for the same words: all four are right for the Thai ... กันไหม / ... ดีไหม, and the grader
//                                 does not swap them. Shall I (an offer) and Let's not are not read.
//  "question-tag-form"  (ERROR / WARNING) a question tag that does not repeat the statement's auxiliary (You are coming, isn't it? You like tea, aren't
//                                 you? She can swim, doesn't she?), whose pronoun is not the subject's (It's cold, isn't she?), or a negative statement
//                                 with a negative tag (He isn't here, isn't he?) is an ERROR; a positive statement with a positive tag (You are new, are
//                                 you?) is a WARNING: an echo tag exists, but it is not the neutral question the course teaches. I'm ..., aren't I? is
//                                 right; Let's ..., shall we? and imperatives (Close the door, will you?) are not read, nor statements whose subject the
//                                 rule cannot find (Lovely weather, isn't it?).
import { canonicalAnswer, PARTICIPLES } from "@/lib/answers/equivalents";
import { normalizeAnswer } from "@/lib/answers/normalize";
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish, QUESTION_TAG } from "./grammar-not-yet";
import { surfaceForms } from "./lexicon";

export const HOW_ABOUT_FORM_RULE = "how-about-form";
export const LETS_FORM_RULE = "lets-form";
export const WHY_DONT_WE_FORM_RULE = "why-dont-we-form";
export const SUGGESTION_ACCEPT_RULE = "suggestion-accept";
export const QUESTION_TAG_FORM_RULE = "question-tag-form";

const NAMES = PROPER_NAMES.map((n) => n.toLowerCase());

function sentences(ctx: RuleContext, read: (file: string, id: string, where: string, raw: string, s: string) => void) {
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          if (f.drill || f.bilingual) continue;
          for (const raw of f.text.split(/(?<=[.!?])\s+|\n+/)) {
            const s = raw.replace(/[’‘]/g, "'").toLowerCase().trim();
            if (s) read(file, ex.id, f.field, raw.trim(), s);
          }
        }
      }
    }
  }
}

type Verbs = { bases: Set<string>; ing: Map<string, string>; ingOf: Map<string, string>; past: Set<string>; participles: Set<string>; nouns: Set<string> };
function verbs(ctx: RuleContext): Verbs {
  const v: Verbs = { bases: new Set(), ing: new Map(), ingOf: new Map(), past: new Set(["used"]), participles: new Set(["been", "gone", ...PARTICIPLES]), nouns: new Set() };
  for (const { item } of ctx.bank.values()) {
    if (item.pos === "noun") for (const f of surfaceForms(item)) v.nouns.add(f);
    if (item.pos !== "verb") continue;
    const base = item.word.toLowerCase().split(/\s+/)[0];
    v.bases.add(base);
    for (const f of surfaceForms(item)) {
      if (/ing$/.test(f) && f !== base) { v.ing.set(f, base); if (!v.ingOf.has(base)) v.ingOf.set(base, f); }
      if (/ed$/.test(f) && f !== base) { v.past.add(f); v.participles.add(f); }
    }
    for (const x of (item.forms?.past ?? "").toLowerCase().split("/")) if (x.trim()) v.past.add(x.trim());
    for (const x of (item.forms?.pastParticiple ?? "").toLowerCase().split("/")) if (x.trim()) v.participles.add(x.trim());
  }
  return v;
}

const PRONOUNS = new Set(["you", "me", "it", "them", "him", "her", "us", "this", "that", "everyone", "everybody"]);

export function checkHowAboutForm(ctx: RuleContext): Problem[] {
  const v = verbs(ctx);
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    const m = /\bhow\s+about\s+(to\s+[a-z]+|[a-z]+)/.exec(s);
    if (!m) return;
    const w = m[1];
    const wrong = /^to\s/.test(w) || (v.bases.has(w) && !v.nouns.has(w) && !PRONOUNS.has(w));
    if (wrong) problems.push({ rule: HOW_ABOUT_FORM_RULE, file, id, message: `${where} "${raw}": How about takes verb-ing or a noun ("How about going to the beach?", "How about lunch?"), never "How about ${w}".` });
  });
  return problems;
}

export function checkLetsForm(ctx: RuleContext): Problem[] {
  const v = verbs(ctx);
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    const m = /\blet's\s+(to\s+[a-z]+|[a-z]+ing)\b/.exec(s);
    if (!m || (!/^to\s/.test(m[1]) && !v.ing.has(m[1]))) return;
    problems.push({ rule: LETS_FORM_RULE, file, id, message: `${where} "${raw}": Let's takes the base verb ("Let's go", "Let's have lunch"), not "let's ${m[1]}".` });
  });
  return problems;
}

export function checkWhyDontWeForm(ctx: RuleContext): Problem[] {
  const v = verbs(ctx);
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    const m = /\bwhy\s+(?:don't|do\s+not)\s+(?:we|you)\s+(to\s+[a-z]+|[a-z]+ing)\b/.exec(s);
    if (!m || (!/^to\s/.test(m[1]) && !v.ing.has(m[1]))) return;
    problems.push({ rule: WHY_DONT_WE_FORM_RULE, file, id, message: `${where} "${raw}": Why don't we / you takes the base verb ("Why don't we take a taxi?"), not "${m[1]}".` });
  });
  return problems;
}

const norm = (s: string) => canonicalAnswer(normalizeAnswer(s));
const clean = (s: string) => s.replace(/[’‘]/g, "'").trim().replace(/[.?!]+$/, "").trim();

/** The verb phrase (base form first) of an accepted suggestion, or undefined. */
function suggestionTail(a: string, v: Verbs): string | undefined {
  const s = clean(a);
  let m = /^(?:shall\s+we|let's|why\s+don't\s+we|why\s+do\s+not\s+we)\s+(.+)$/i.exec(s);
  if (m && !/^not\b/i.test(m[1])) return m[1];
  m = /^how\s+about\s+([a-z]+ing)\b(.*)$/i.exec(s);
  if (m && v.ing.has(m[1].toLowerCase())) return `${v.ing.get(m[1].toLowerCase())}${m[2]}`;
  return undefined;
}

export function checkSuggestionAccept(ctx: RuleContext): Problem[] {
  const v = verbs(ctx);
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const accepted = new Set(ex.accept.map(norm));
        const missing: string[] = [];
        for (const a of ex.accept) {
          const tail = suggestionTail(a, v);
          if (!tail) continue;
          const [verb, ...rest] = tail.split(" ");
          const ing = v.ingOf.get(verb.toLowerCase());
          const forms = [`Shall we ${tail}?`, `Let's ${tail}`, `Why don't we ${tail}?`, ...(ing ? [`How about ${[ing, ...rest].join(" ")}?`] : [])];
          for (const f of forms) if (!accepted.has(norm(f)) && !missing.some((x) => norm(x) === norm(f))) missing.push(f);
        }
        if (missing.length) problems.push({ rule: SUGGESTION_ACCEPT_RULE, file, id: ex.id, message: `accept has a suggestion but not all four forms: add ${missing.map((m) => `"${m}"`).join(", ")}. Shall we / Let's / Why don't we / How about + -ing are all right for ... กันไหม, and the grader does not swap them.` });
      }
    }
  }
  return problems;
}

// ---- question tags ----
type Tok = { w: string; alts?: string[]; neg?: boolean; contracted?: boolean };
const NEG_AUX: Readonly<Record<string, string>> = { "won't": "will", "shan't": "shall", "can't": "can", cannot: "can" };
const SUFFIX: Readonly<Record<string, string[]>> = { "'re": ["are"], "'m": ["am"], "'ve": ["have"], "'ll": ["will"], "'s": ["is", "has"], "'d": ["would", "had"] };
const AUX = new Set(["am", "is", "are", "was", "were", "do", "does", "did", "have", "has", "had", "can", "could", "will", "would", "shall", "should", "must", "might", "may"]);
const SUBJECT_PRONOUN: Readonly<Record<string, string[]>> = {
  i: ["i"], you: ["you"], we: ["we"], they: ["they"], he: ["he"], she: ["she"], it: ["it"], there: ["there"], this: ["it"], that: ["it"], these: ["they"], those: ["they"],
  everyone: ["they"], everybody: ["they"], someone: ["they"], somebody: ["they"], nobody: ["they"], "no one": ["they"], nothing: ["it"], everything: ["it"], something: ["it"],
};
const PLURAL_INDEFINITE = new Set(["everyone", "everybody", "someone", "somebody", "nobody", "no one"]);
const DETERMINERS = new Set(["the", "my", "your", "his", "her", "our", "their", "a", "an", "this", "that", "these", "those", "its"]);
const SKIP_ADVERBS = new Set(["never", "always", "usually", "often", "sometimes", "really", "just", "already", "also", "still", "rarely"]);
const NEGATIVE_WORDS = new Set(["never", "nobody", "nothing", "no", "none", "hardly", "rarely"]);
const AUX_PAIRS: Readonly<Record<string, string>> = { was: "were", were: "was", is: "are", are: "is", has: "have", have: "has", does: "do", do: "does" };
const MAIN_HAVE: Readonly<Record<string, string>> = { have: "do", has: "does", had: "did" };

function toks(clause: string): Tok[] {
  const out: Tok[] = [];
  for (const raw of clause.match(/[a-z]+(?:'[a-z]+)?/g) ?? []) {
    if (NEG_AUX[raw]) { out.push({ w: NEG_AUX[raw], neg: true }); continue; }
    if (/n't$/.test(raw)) { out.push({ w: raw.slice(0, -3), neg: true }); continue; }
    const m = /^([a-z]+)('re|'m|'ve|'ll|'s|'d)$/.exec(raw);
    if (m && SUBJECT_PRONOUN[m[1]]) { out.push({ w: m[1] }, { w: SUFFIX[m[2]][0], alts: SUFFIX[m[2]], contracted: true }); continue; }
    out.push({ w: m ? m[1] : raw }); // a name's 's is a possessive or "is": read as the name
  }
  return out;
}

type Tag = { aux: string; neg: boolean; pronoun: string };
type Statement = { aux: string[]; neg: boolean; pronouns?: string[]; subject: string };

/** The statement before the tag: its subject, the auxiliary the tag must repeat, and its polarity; undefined when the rule cannot tell. */
function readStatement(clause: string, v: Verbs): Statement | undefined {
  const t = toks(clause);
  if (t.length < 2) return undefined;
  let k: number, pronouns: string[] | undefined;
  const two = `${t[0].w} ${t[1]?.w ?? ""}`;
  if (SUBJECT_PRONOUN[two]) { pronouns = SUBJECT_PRONOUN[two]; k = 2; }
  else if (SUBJECT_PRONOUN[t[0].w] && !(DETERMINERS.has(t[0].w) && !AUX.has(t[1].w) && !v.bases.has(t[1].w.replace(/(?:es|s)$/, "")) && !v.past.has(t[1].w))) { pronouns = SUBJECT_PRONOUN[t[0].w]; k = 1; }
  else if (NAMES.includes(t[0].w)) { pronouns = ["he", "she"]; k = 1; }
  else if (DETERMINERS.has(t[0].w)) {
    k = 2; // the head noun
    const isVerb = (w: string) => AUX.has(w) || v.bases.has(w) || v.past.has(w) || (/s$/.test(w) && (v.bases.has(w.slice(0, -1)) || v.bases.has(w.slice(0, -2)) || v.bases.has(`${w.slice(0, -3)}y`)));
    while (k < t.length && k < 4 && !isVerb(t[k].w)) k++;
  } else return undefined;
  let neg = t.slice(0, k).some((x) => NEGATIVE_WORDS.has(x.w)) || (t[0].w === "no" && t[1]?.w === "one");
  while (k < t.length && SKIP_ADVERBS.has(t[k].w)) { if (NEGATIVE_WORDS.has(t[k].w)) neg = true; k++; }
  const verb = t[k];
  if (!verb) return undefined;
  const rest = t.slice(k + 1);
  if (rest.some((x) => NEGATIVE_WORDS.has(x.w))) neg = true;
  const subject = t.slice(0, Math.min(k, 2)).map((x) => x.w).join(" ");
  if (AUX.has(verb.w)) {
    neg = neg || !!verb.neg || rest[0]?.w === "not";
    const aux = [...(verb.alts ?? [verb.w])];
    const after = rest[0]?.w === "not" ? rest[1]?.w : rest[0]?.w;
    if (MAIN_HAVE[verb.w] && !verb.contracted && !(after && (v.participles.has(after) || after === "to"))) aux.push(MAIN_HAVE[verb.w]); // You have a car, don't you? / haven't you?
    return { aux, neg, pronouns, subject };
  }
  const w = verb.w;
  if (v.past.has(w)) return { aux: ["did"], neg, pronouns, subject };
  if (v.bases.has(w)) return { aux: ["do"], neg, pronouns, subject };
  if (/s$/.test(w) && (v.bases.has(w.slice(0, -1)) || v.bases.has(w.slice(0, -2)) || v.bases.has(`${w.slice(0, -3)}y`))) return { aux: ["does"], neg, pronouns, subject };
  return undefined;
}

export function checkQuestionTagForm(ctx: RuleContext): Problem[] {
  const v = verbs(ctx);
  const problems: Problem[] = [];
  sentences(ctx, (file, id, where, raw, s) => {
    const line = s.replace(/^[a-z]+:\s*/, "").replace(/^["“]/, "");
    const m = QUESTION_TAG.exec(line);
    if (!m) return;
    const tagWord = m[1];
    const tag: Tag = { aux: NEG_AUX[tagWord] ?? tagWord.replace(/n't$/, ""), neg: /n't$/.test(tagWord), pronoun: m[2] };
    const before = line.slice(0, m.index);
    const clause = before.split(",").pop()!.trim();
    if (/^let's\b/.test(clause)) return;
    const st = readStatement(clause, v);
    if (!st) return;
    const report = (why: string, warning = false) => problems.push({ rule: QUESTION_TAG_FORM_RULE, file, id, ...(warning ? { severity: "warning" as const } : {}), message: `${where} "${raw}": ${why}` });
    const iAmTag = st.subject === "i" && st.aux.includes("am") && tag.aux === "are" && tag.neg && tag.pronoun === "i"; // I'm late, aren't I?
    const aux = PLURAL_INDEFINITE.has(st.subject) ? [...st.aux, ...st.aux.map((a) => AUX_PAIRS[a]).filter(Boolean)] : st.aux;
    if (!iAmTag && !aux.includes(tag.aux)) { report(`the tag repeats the auxiliary of the statement: "${st.aux[0]}" (with the other polarity), not "${tag.aux}" ("You are coming, aren't you?", "You like tea, don't you?", "She can swim, can't she?").`); return; }
    if (st.pronouns && !st.pronouns.includes(tag.pronoun)) { report(`the tag uses the subject's pronoun ("${st.pronouns.join(" / ")}"), not "${tag.pronoun}" ("It's cold, isn't it?", "You're new, aren't you?").`); return; }
    if (st.neg && tag.neg) { report(`a negative statement takes a positive tag ("He isn't here, is he?", "You don't eat meat, do you?").`); return; }
    if (!st.neg && !tag.neg) report(`a positive statement takes a negative tag for a real question ("You're new, aren't you?"); a positive tag (an echo: "So you're new, are you?") is not taught.`, true);
  });
  return problems;
}
