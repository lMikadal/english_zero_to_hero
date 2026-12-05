// Rules for the linking words of phase 4 week 44 (although / however 302, purpose 303; the structures themselves are the grammar-not-yet gates
// "although-however" and "purpose").
//  "although-but"        (ERROR)   although / even though and but in the same sentence ("Although it was late, but we went out"): the Thai แม้ว่า ...
//                                  แต่ ... pattern. Use one of them: "Although it was late, we went out" or "It was late, but we went out".
//  "however-punctuation" (WARNING) however that links two sentences with no full stop / semicolon before it ("It was raining however we went out",
//                                  "The app is free, however it has adverts") or that opens a sentence with no comma after it ("However we went out").
//                                  However between two commas ("The app, however, is free"), at the end ("..., however.") and however + much / hard ...
//                                  (no matter how) are right and not read, and so is a mention of the word (a capital However in mid-sentence, the word
//                                  alone as a fill-in answer). A warning: punctuation is style the grader ignores.
//  "so-that-to"          (ERROR)   so that + to / a bare verb ("so that to buy", "so that protect your account"): so that needs a clause (so that I can buy).
//  "for-to"              (ERROR)   for to + verb ("I went there for to buy milk"): the Thai เพื่อ is to / in order to, not for to.
//  "purpose-accept"      (ERROR)   a translate_th_en whose Thai has เพื่อ: an accept with in order to + verb must also accept plain to + verb, and an accept
//                                  with one to + verb of purpose (after a noun or an adverb, not after want / need / told me ...) must also accept in order to.
//  "however-accept"      (ERROR)   a translate_th_en whose Thai has แม้ว่า / ถึงแม้: an accept with ", but" must also accept ". However," for the same clauses,
//                                  and the other way round (review PR 118; both are right, the grader drops punctuation but does not swap but / however).
//  "tts-symbols"         (WARNING) # @ & % in a text that is read aloud (audioText, repeat / shadowing text, a reading text, a roleplay partner line,
//                                  card and vocab examples): TTS reads them unpredictably ("hash", "pound", or nothing).
//  "turn-opens-however"  (WARNING) a dialogue turn ("Dan: However, ...") or a roleplay line that starts with However, right after another speaker:
//                                  However links two sentences of one writer; in speech a reply starts with "Yes, but ...".
//  "despite-form"        (ERROR)   week 45: despite of ("Despite of the rain"), in spite without of ("In spite the rain"), and despite / in spite of + a clause
//                                  ("Despite it was raining", "in spite of the weather was bad"): they take a noun or verb-ing; a clause needs although.
//                                  "despite the fact that ..." is right and not read.
//  "despite-accept"      (ERROR)   a translate_th_en accept with despite must also accept in spite of for the same sentence, and the other way round (both right,
//                                  the grader does not swap them).
// Grammar cards are not read by the form rules (they show the wrong form on purpose).
import { canonicalAnswer } from "@/lib/answers/equivalents";
import { normalizeAnswer } from "@/lib/answers/normalize";
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";
import { learnerEnglish } from "./learner-text";
import { surfaceForms } from "./lexicon";
import { PROPER_NAMES } from "./allowlists";

export const ALTHOUGH_BUT_RULE = "although-but";
export const HOWEVER_PUNCTUATION_RULE = "however-punctuation";
export const SO_THAT_TO_RULE = "so-that-to";
export const FOR_TO_RULE = "for-to";
export const PURPOSE_ACCEPT_RULE = "purpose-accept";
export const HOWEVER_ACCEPT_RULE = "however-accept";
export const TTS_SYMBOLS_RULE = "tts-symbols";
export const TURN_OPENS_HOWEVER_RULE = "turn-opens-however";
export const DESPITE_FORM_RULE = "despite-form";
export const DESPITE_ACCEPT_RULE = "despite-accept";

/** The learner-facing English of every exercise (not grammar cards) and of vocab examples, sentence by sentence, as written (case and punctuation kept). */
function eachSentence(ctx: RuleContext, read: (file: string, id: string, where: string, sentence: string) => void) {
  const split = (file: string, id: string, where: string, text: string) => { for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) if (sentence.trim()) read(file, id, where, sentence.trim()); };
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

export function checkAlthoughBut(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  eachSentence(ctx, (file, id, where, sentence) => {
    const s = sentence.toLowerCase();
    if (/\b(?:although|even\s+though)\b/.test(s) && /\bbut\b/.test(s)) problems.push({ rule: ALTHOUGH_BUT_RULE, file, id, message: `${where} "${sentence}": although and but in one sentence (the Thai แม้ว่า ... แต่ ...). Use one of them: "Although it was late, we went out" or "It was late, but we went out".` });
  });
  return problems;
}

/** however + one of these is "no matter how" (However hard I try, ...), not the linking word. */
const HOWEVER_DEGREE = new Set(["much", "many", "hard", "long", "often", "far", "fast", "late", "early", "carefully", "careful", "good", "well", "big", "small", "strong", "expensive", "cheap", "busy", "tired", "difficult", "easy", "old", "young", "quickly", "slowly"]);

export function checkHoweverPunctuation(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  eachSentence(ctx, (file, id, where, sentence) => {
    for (const m of sentence.matchAll(/\bhowever\b/gi)) {
      const before = sentence.slice(0, m.index).trimEnd();
      const after = sentence.slice(m.index! + m[0].length);
      const next = (/^\s*([A-Za-z']+)/.exec(after)?.[1] ?? "").toLowerCase();
      if (HOWEVER_DEGREE.has(next)) continue;
      // a mention of the word, not the linking word: a capital However in mid-sentence ("Use although once and However once") or the word alone (a fill-in answer)
      if ((m[0] === "However" && before !== "" && !/[.!?:"“;]$/.test(before)) || sentence.trim().replace(/[.!?]$/, "").toLowerCase() === "however") continue;
      const commaAfter = /^\s*,/.test(after);
      const endAfter = /^\s*[.!?]?\s*$/.test(after);
      let ok: boolean;
      if (before === "" || /[.!?:"“]$/.test(before)) ok = commaAfter; // opens a sentence: However, ...
      else if (before.endsWith(";")) ok = commaAfter; // ...; however, ...
      else if (before.endsWith(",")) ok = commaAfter || endAfter; // ..., however, ... (an aside) or ..., however.
      else ok = false; // two clauses with nothing between them
      if (!ok) problems.push({ rule: HOWEVER_PUNCTUATION_RULE, file, id, severity: "warning", message: `${where} "${sentence}": however that links two sentences needs a full stop (or a semicolon) before it and a comma after it ("It was raining. However, we went out."); in the middle of one clause it goes between commas ("The app, however, is free").` });
    }
  });
  return problems;
}

/** The base verbs of the bank that are not also nouns (so that work ... may be a noun subject). */
function bareVerbs(ctx: RuleContext): Set<string> {
  const nouns = new Set<string>();
  for (const { item } of ctx.bank.values()) if (item.pos === "noun") for (const f of surfaceForms(item)) nouns.add(f);
  const out = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb") continue;
    const w = item.word.toLowerCase().split(/\s+/)[0];
    if (!nouns.has(w)) out.add(w);
  }
  return out;
}

export function checkSoThatTo(ctx: RuleContext): Problem[] {
  const verbs = bareVerbs(ctx);
  const problems: Problem[] = [];
  eachSentence(ctx, (file, id, where, sentence) => {
    const s = sentence.replace(/[’]/g, "'").toLowerCase();
    const m = /\bso\s+that\s+([a-z]+)\b(?!')/.exec(s);
    if (m && (m[1] === "to" || verbs.has(m[1]))) problems.push({ rule: SO_THAT_TO_RULE, file, id, message: `${where} "${sentence}": so that needs a subject and a verb after it ("so that I can buy a bike", "so that nobody can open it"); with a verb alone use to / in order to ("to buy a bike").` });
  });
  return problems;
}

export function checkForTo(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  eachSentence(ctx, (file, id, where, sentence) => {
    if (/\bfor\s+to\s+[a-z]/i.test(sentence)) problems.push({ rule: FOR_TO_RULE, file, id, message: `${where} "${sentence}": for to + verb is not English. Purpose is to / in order to + verb ("I went there to buy milk"); for takes a noun or -ing ("This app is for learning English").` });
  });
  return problems;
}

/** Words before "to" that make it part of the verb pattern (want to, told me to), not a purpose: no in order to variant is asked for. */
const TO_TAKERS = new Set(["want", "wants", "wanted", "need", "needs", "needed", "like", "likes", "liked", "love", "loves", "loved", "hate", "hates", "hated", "hope", "hopes", "hoped",
  "going", "have", "has", "had", "used", "able", "try", "tries", "tried", "decide", "decides", "decided", "plan", "plans", "planned", "learn", "learns", "learned", "learnt", "forget", "forgot",
  "remember", "remembered", "start", "started", "begin", "began", "agree", "agreed", "promise", "promised", "manage", "managed", "would", "'d", "how", "what", "where", "when", "which", "who", "whether",
  "easy", "hard", "difficult", "important", "time", "ready", "happy", "sorry", "nice", "first", "last", "next", "way", "order", "about", "enough", "too", "ought", "seem", "seems", "seemed", "afford", "refuse", "refused", "offer", "offered", "expect", "expected", "wish"]);
/** Words two before "to" that take a person + to (told me to, asked Leo to, want you to): not a purpose. */
const PERSON_TO_TAKERS = new Set(["told", "tell", "tells", "asked", "ask", "asks", "want", "wants", "wanted", "need", "needs", "needed", "allow", "allows", "allowed", "advise", "advised", "advises", "remind", "reminded", "reminds", "warn", "warned", "warns", "help", "helps", "helped", "encourage", "encouraged", "encourages", "expect", "expected", "invite", "invited", "teach", "taught", "would", "like", "'d"]);
const norm = (s: string) => canonicalAnswer(normalizeAnswer(s));

/** The other purpose form of an accepted answer (in order to <-> to), or nothing when the to is not clearly a purpose. */
export function purposeVariants(sentence: string, verbs: ReadonlySet<string>): string[] {
  if (/\bin\s+order\s+to\b/i.test(sentence)) return [sentence.replace(/\bin\s+order\s+to\b/i, "to")];
  if (/\bso\s+that\b/i.test(sentence)) return [];
  const words = sentence.split(/\s+/);
  const at: number[] = [];
  words.forEach((w, i) => {
    if (w.toLowerCase() !== "to" || i === 0) return;
    const next = (words[i + 1] ?? "").toLowerCase().replace(/[^a-z']/g, "");
    const prev = words[i - 1].toLowerCase().replace(/[^a-z']/g, "");
    const prev2 = (words[i - 2] ?? "").toLowerCase().replace(/[^a-z']/g, "");
    if (!verbs.has(next) || TO_TAKERS.has(prev) || PERSON_TO_TAKERS.has(prev2) || verbs.has(prev)) return;
    at.push(i);
  });
  if (at.length !== 1) return [];
  const i = at[0];
  return [[...words.slice(0, i), "in order to", ...words.slice(i + 1)].join(" ")];
}

export function checkPurposeAccept(ctx: RuleContext): Problem[] {
  const verbs = new Set<string>();
  for (const { item } of ctx.bank.values()) if (item.pos === "verb") verbs.add(item.word.toLowerCase().split(/\s+/)[0]);
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en" || !/เพื่อ/.test(ex.th)) continue;
        const accepted = new Set(ex.accept.map(norm));
        const missing: string[] = [];
        for (const a of ex.accept) for (const v of purposeVariants(a, verbs)) if (!accepted.has(norm(v)) && !missing.some((m) => norm(m) === norm(v))) missing.push(v);
        if (missing.length) problems.push({ rule: PURPOSE_ACCEPT_RULE, file, id: ex.id, message: `the Thai has เพื่อ and accept has a purpose with to / in order to but not the other form: add ${missing.map((m) => `"${m}"`).join(", ")}. Both "to buy" and "in order to buy" are right; the grader does not add or drop words.` });
      }
    }
  }
  return problems;
}

/** ", but" <-> ". However," in one accepted answer. */
export function howeverVariants(sentence: string): string[] {
  if (/,\s*but\s+/i.test(sentence)) return [sentence.replace(/,\s*but\s+/i, ". However, ")];
  const m = /\.\s*However,?\s+(.)/.exec(sentence);
  if (m) return [`${sentence.slice(0, m.index)}, but ${m[1].toLowerCase()}${sentence.slice(m.index + m[0].length)}`];
  return [];
}

export function checkHoweverAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en" || !/แม้ว่า|ถึงแม้/.test(ex.th)) continue;
        const accepted = new Set(ex.accept.map(norm));
        const missing: string[] = [];
        for (const a of ex.accept) for (const v of howeverVariants(a)) if (!accepted.has(norm(v)) && !missing.some((m) => norm(m) === norm(v))) missing.push(v);
        if (missing.length) problems.push({ rule: HOWEVER_ACCEPT_RULE, file, id: ex.id, message: `the Thai has แม้ว่า / ถึงแม้ and accept has one of ", but" / ". However," but not the other: add ${missing.map((m) => `"${m}"`).join(", ")}. Both are right; the grader does not swap but and however.` });
      }
    }
  }
  return problems;
}

const TTS_SYMBOL = /[#@&%]/;
/** The texts of an exercise that the app reads aloud. */
const READ_ALOUD = new Set(["repeat_after_me", "listen_choose", "dictation", "shadowing", "read_passage", "roleplay", "grammar_note"]);
export function checkTtsSymbols(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const warn = (file: string, id: string, where: string, text: string) => {
    if (TTS_SYMBOL.test(text)) problems.push({ rule: TTS_SYMBOLS_RULE, file, id, severity: "warning", message: `${where} "${text}" is read aloud and has a symbol (# @ & %): the app voice (TTS) reads it unpredictably. Write it in words ("and", "per cent") or leave it out.` });
  };
  for (const [vid] of ctx.taughtIn) {
    const entry = ctx.bank.get(vid);
    entry?.item.examples.forEach((ex, i) => warn(entry.file, vid, `examples[${i}]`, ex.en));
  }
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (!READ_ALOUD.has(ex.type)) continue;
        const f = learnerEnglish(ex).find((x) => !/^(?:choices|question|table|turns\[\d+\]\.(?:sample|hint))/.test(x.field) && TTS_SYMBOL.test(x.text)); // one warning per exercise
        if (f) warn(file, ex.id, f.field, f.text);
      }
    }
  }
  return problems;
}

export function checkTurnOpensHowever(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const warn = (file: string, id: string, where: string, line: string) => problems.push({ rule: TURN_OPENS_HOWEVER_RULE, file, id, severity: "warning", message: `${where} "${line}": a reply to another speaker does not start with However, (it links two sentences of one writer). Say "Yes, but ..." or "But ...".` });
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "roleplay") {
          (ex.turns ?? []).forEach((t, i) => {
            if (/^\s*however\b/i.test(t.sample.en)) warn(file, ex.id, `turns[${i}].sample.en`, t.sample.en);
            if (i > 0 && /^\s*however\b/i.test(t.partner.en)) warn(file, ex.id, `turns[${i}].partner.en`, t.partner.en);
          });
          continue;
        }
        if (ex.type === "grammar_note") continue;
        for (const f of learnerEnglish(ex)) {
          let last = "";
          for (const m of f.text.matchAll(/(?:^|[.!?"]\s+)([A-Z][a-z]+(?:'s [a-z]+)?):\s+(However\b)?/g)) {
            if (m[2] && last && last !== m[1]) { warn(file, ex.id, f.field, f.text.slice(m.index, m.index + 60).trim()); break; }
            last = m[1];
          }
        }
      }
    }
  }
  return problems;
}

const DESPITE_AUX = new Set(["am", "is", "are", "was", "were", "isn't", "aren't", "wasn't", "weren't", "has", "have", "had", "hasn't", "haven't", "hadn't", "do", "does", "did", "don't", "doesn't", "didn't",
  "can", "can't", "could", "couldn't", "will", "won't", "would", "wouldn't", "must", "should", "might", "may"]);
const DESPITE_PRONOUNS = new Set(["i", "you", "he", "she", "it", "we", "they", "there"]);
const DESPITE_DETS = new Set(["the", "my", "your", "his", "her", "our", "their", "this", "that", "a", "an", "its"]);
const DESPITE_NAMES = new Set(PROPER_NAMES.map((n) => n.toLowerCase()));

/** The verb forms that can follow a subject: every form of a bank verb but -ing (any subject), and the past / -s forms of verbs that are not nouns too (after a noun subject). */
function despiteVerbs(ctx: RuleContext): { any: Set<string>; afterNoun: Set<string> } {
  const nouns = new Set<string>();
  for (const { item } of ctx.bank.values()) if (item.pos === "noun") for (const f of surfaceForms(item)) nouns.add(f);
  const any = new Set<string>(DESPITE_AUX), afterNoun = new Set<string>(DESPITE_AUX);
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb") continue;
    const base = item.word.toLowerCase().split(/\s+/)[0];
    for (const f of surfaceForms(item)) {
      if (/ing$/.test(f) || f.includes(" ")) continue;
      any.add(f);
      if (f !== base && !nouns.has(f)) afterNoun.add(f);
    }
  }
  return { any, afterNoun };
}

/** What is wrong with despite / in spite of in one sentence (lower case), or nothing. */
export function despiteProblem(sentence: string, verbs: { any: ReadonlySet<string>; afterNoun: ReadonlySet<string> }): string | undefined {
  const s = sentence.replace(/[’]/g, "'").toLowerCase();
  if (/\bdespite\s+of\b/.test(s)) return `"despite of" is not English: write "despite the rain" or "in spite of the rain".`;
  if (/\bin\s+spite\b(?!\s+of\b)/.test(s)) return `"in spite" needs "of": "in spite of the rain" (or "despite the rain").`;
  for (const m of s.matchAll(/\b(?:despite|in\s+spite\s+of)\s+([^,.;:!?]*)/g)) {
    const t = m[1].match(/[a-z]+(?:'[a-z]+)?/g) ?? [];
    if (t[0] === "the" && t[1] === "fact" && t[2] === "that") continue;
    let clause = false;
    if ((DESPITE_PRONOUNS.has(t[0] ?? "") || DESPITE_NAMES.has(t[0] ?? "")) && verbs.any.has(t[1] ?? "")) clause = true;
    else if (/^(?:i|you|he|she|it|we|they|there)'(?:s|re|m|ve|d|ll)$/.test(t[0] ?? "")) clause = true;
    else if (DESPITE_DETS.has(t[0] ?? "")) {
      for (let k = 2; k <= 3; k++) if (verbs.afterNoun.has(t[k] ?? "") && !DESPITE_DETS.has(t[k - 1] ?? "")) { clause = true; break; }
    }
    if (clause) return `despite / in spite of take a noun or verb-ing, not a clause ("despite the rain", "despite being tired"); with a subject and a verb use although ("although it was raining").`;
  }
  return undefined;
}

export function checkDespiteForm(ctx: RuleContext): Problem[] {
  const verbs = despiteVerbs(ctx);
  const problems: Problem[] = [];
  eachSentence(ctx, (file, id, where, sentence) => {
    const why = despiteProblem(sentence, verbs);
    if (why) problems.push({ rule: DESPITE_FORM_RULE, file, id, message: `${where} "${sentence}": ${why}` });
  });
  return problems;
}

/** despite <-> in spite of in one accepted answer (the first one only). */
export function despiteVariants(sentence: string): string[] {
  const m = /\b(despite|in\s+spite\s+of)\b/i.exec(sentence);
  if (!m) return [];
  const capital = /^[A-Z]/.test(m[1]);
  const other = /^despite$/i.test(m[1]) ? (capital ? "In spite of" : "in spite of") : (capital ? "Despite" : "despite");
  return [`${sentence.slice(0, m.index)}${other}${sentence.slice(m.index + m[0].length)}`];
}

export function checkDespiteAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const accepted = new Set(ex.accept.map(norm));
        const missing: string[] = [];
        for (const a of ex.accept) for (const v of despiteVariants(a)) if (!accepted.has(norm(v)) && !missing.some((m) => norm(m) === norm(v))) missing.push(v);
        if (missing.length) problems.push({ rule: DESPITE_ACCEPT_RULE, file, id: ex.id, message: `accept has one of despite / in spite of but not the other: add ${missing.map((m) => `"${m}"`).join(", ")}. Both are right; the grader does not swap them.` });
      }
    }
  }
  return problems;
}
