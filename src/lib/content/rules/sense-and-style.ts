// Rules from the PR #98 review (weeks 30-31).
//  "pos-sense"               (WARNING) a bank word whose ONLY entry is a verb, used as a noun: right after a / an / the / my / your / his / her /
//                                      our / their, or after one adjective or noun modifier ("your excuses", "a surprising show", "the school show").
//                                      taught-words passes such a word on its spelling, but the learner has only met the verb ("Excuse me", "show me").
//                                      Not flagged: the nouns of NOUN_USE_OK, everyday nouns that the lessons have used since phase 1 and whose meaning
//                                      is the verb's ("a walk", "a drink", "my work"): give a word a noun entry instead of adding it there.
//  "but-comma"               (WARNING) but + subject + verb with no comma before it, in a grammar card (examples and the ✓ side of a ผิดบ่อย pair)
//                                      and in the model answer of a translate_th_en. Extra accepted answers are not read: the grader ignores commas.
//  ("reported-speech-not-yet", an ERROR rule for said + a clause before day 288, is the grammar-not-yet gate "reported-statements" since week 42.)
//  "thai-synonym-accept"     (WARNING) a translate_th_en whose Thai has a word of THAI_SYNONYMS (กลัว: afraid / scared / frightened) and whose accept
//                                      list has one of the family must accept every member that is TAUGHT by that day. One family for now; add a row.
// Rules from the review of PR 102 (weeks 32-33):
//  "first-determiner"        (WARNING) the / my / your / his / her / its / our / their + first while every bank entry of "first" is an adverb
//                                      ("First, heat the oil"): "the first time" is the ordinal, which the learner has not met. Add a determiner entry.
//  "use-in-sentence-copy"    (WARNING) a use_in_sentence sample equal (case, punctuation and a "Name:" label aside) to a sentence of another
//                                      exercise of the same lesson: the sample should show a new sentence, not the one the learner just built.
import { PARTICIPLES } from "@/lib/answers/equivalents";
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish, isExtraAccept } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const POS_SENSE_RULE = "pos-sense";
export const BUT_COMMA_RULE = "but-comma";
export const THAI_SYNONYM_ACCEPT_RULE = "thai-synonym-accept";
export const FIRST_DETERMINER_RULE = "first-determiner";
export const USE_IN_SENTENCE_COPY_RULE = "use-in-sentence-copy";

export function checkFirstDeterminer(ctx: RuleContext): Problem[] {
  const entries = [...ctx.bank.values()].filter(({ item }) => item.word.toLowerCase() === "first");
  if (entries.length === 0 || entries.some(({ item }) => item.pos !== "adverb")) return [];
  const problems: Problem[] = [];
  const ORDINAL = /\b(?:the|my|your|his|her|its|our|their)\s+first\b/i;
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        for (const f of checkedEnglish(ex)) {
          if (f.drill || f.bilingual || isExtraAccept(ex, f.field)) continue;
          const m = ORDINAL.exec(f.text.replace(/[’]/g, "'"));
          if (m) problems.push({ rule: FIRST_DETERMINER_RULE, file, id: ex.id, severity: "warning", message: `${f.field}: "${m[0]}" uses first as an ordinal (the first time, my first day), but the bank has first only as an adverb ("First, heat the oil"). Reword it, or add and teach a determiner entry for first.` });
        }
      }
    }
  }
  return problems;
}

const normSentence = (s: string) => s.replace(/[’]/g, "'").replace(/^\s*[A-Z][a-z]+:\s*/, "").toLowerCase().replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();
export function checkUseInSentenceCopy(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    const exercises = sections.flatMap((s) => s.exercises);
    for (const ex of exercises) {
      if (ex.type !== "use_in_sentence") continue;
      const others = new Set<string>();
      for (const o of exercises) {
        if (o === ex) continue;
        for (const f of checkedEnglish(o)) for (const part of f.text.split(/(?<=[.!?])\s+|\n+/)) { const n = normSentence(part); if (n) others.add(n); }
      }
      (ex.samples ?? []).forEach((sample, i) => {
        if (others.has(normSentence(sample.en))) problems.push({ rule: USE_IN_SENTENCE_COPY_RULE, file, id: ex.id, severity: "warning", message: `samples[${i}] "${sample.en}" repeats a sentence of another exercise in this lesson; give the learner a new example sentence.` });
      });
    }
  }
  return problems;
}

export const SAMPLE_COPIES_MODEL_RULE = "sample-copies-model";
/**
 * "sample-copies-model" (ERROR, review PR 110): a speak_answer sampleAnswer or a use_in_sentence sample whose whole text equals (normalised) an audioText or a
 * read_passage text of the same lesson. The learner compares their own answer with the sample after hearing the model, so a copy shows nothing new
 * (d280-speak-02 repeated the model news of d280-listen-01). Sentence-level repeats of use_in_sentence samples stay with use-in-sentence-copy (warning).
 */
export const SAMPLE_COPIES_MODEL_FROM_DAY = 271; // days 9, 97, 209 and 270 repeat the model on purpose (270: CURRICULUM 6, the model story is the sample)
export function checkSampleCopiesModel(ctx: RuleContext, fromDay = SAMPLE_COPIES_MODEL_FROM_DAY): Problem[] {
  const problems: Problem[] = [];
  const whole = (s: string) => s.replace(/[’]/g, "'").toLowerCase().replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();
  for (const { file, day, sections } of ctx.units) {
    if (day < fromDay) continue;
    const exercises = sections.flatMap((s) => s.exercises);
    const models = new Set(exercises.flatMap((o) => (o.type === "listen_choose" || o.type === "dictation" ? [o.audioText] : o.type === "read_passage" ? [o.text] : [])).map(whole));
    for (const ex of exercises) {
      const samples = ex.type === "speak_answer" ? [ex.sampleAnswer] : ex.type === "use_in_sentence" ? (ex.samples ?? []).map((x) => x.en) : [];
      for (const sample of samples) {
        if (models.has(whole(sample))) problems.push({ rule: SAMPLE_COPIES_MODEL_RULE, file, id: ex.id, message: `the sample "${sample.slice(0, 60)}..." is the same text as a listening or reading model of this lesson. Write a different sample (another story with the same structure), so the learner sees a second correct answer.` });
      }
    }
  }
  return problems;
}

const DETERMINERS = new Set(["a", "an", "the", "my", "your", "his", "our", "their"]);
const PREPOSITIONS = new Set(["at", "in", "on", "for", "with", "of", "and", "too"]);
const AUXILIARIES = new Set(["do", "does", "did", "will", "can", "could", "should", "must", "would", "to"]);
/** Verb-only bank words whose noun use is the same idea and has been in the lessons since phase 1-2 (counted on days 1-217, see docs/FINDINGS.md). */
// counted on 217 lessons + 6 checkpoints (2026-12-01): promise 13 uses since day 107, work 3, hurt 3 ("his stomach hurt"), pass 1 (boarding pass), drink 1
/** have / get before a determiner: what follows is the causative object and its participle (I had my hair cut), not a noun compound. */
const CAUSATIVE_HAVE_GET = new Set(["have", "has", "had", "having", "get", "gets", "got", "getting"]);
export const NOUN_USE_OK: ReadonlySet<string> = new Set(["walk", "promise", "work", "hurt", "pass", "drink"]);

// he / she / it, or a name that is not a possessive ("Leo's class" is a noun phrase), then a word ending in -s; "teach Ann chess" is an object, so a name only opens a sentence
const THIRD_PERSON_VERB = new RegExp(`(?:\\b(?:he|she|it)|^(?:${PROPER_NAMES.map((n) => n.toLowerCase()).join("|")}))\\s+([a-z]+s)\\b`, "g");
export function checkPosSense(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const nouns = new Set<string>(), verbs = new Set<string>(), adjectives = new Set<string>(), others = new Set<string>(), nounPlurals = new Set<string>(); // "leaves" (leaf) is not the verb leave
  for (const { item } of ctx.bank.values()) {
    const word = item.word.toLowerCase();
    if (word.includes(" ")) continue;
    if (item.pos === "verb") verbs.add(word);
    else others.add(word);
    if (item.pos === "noun") nouns.add(word);
    if (item.pos === "adjective") adjectives.add(word);
    if (item.pos === "noun" && item.forms?.plural) nounPlurals.add(item.forms.plural.toLowerCase());
  }
  const verbOnly = (t: string): string | undefined => nounPlurals.has(t) ? undefined : [t, t.replace(/s$/, ""), t.replace(/es$/, "")].find((x) => verbs.has(x) && !others.has(x) && !NOUN_USE_OK.has(x));
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          if (f.drill || f.bilingual || isExtraAccept(ex, f.field)) continue;
          for (const sentence of f.text.split(/(?<=[.!?:])\s+|\n+/)) {
            const t = tokenize(sentence);
            const hit = t.flatMap((d, i) => {
              if (!DETERMINERS.has(d)) return [];
              // had my hair cut, got the phone repaired: a participle after have / get + a noun phrase is the causative (week 49), not a noun ("He has a magic show" still is)
              const causative = CAUSATIVE_HAVE_GET.has(t[i - 1] ?? "") && [t[i + 1], t[i + 2]].some((x) => !!x && (PARTICIPLES.has(x) || /ed$/.test(x)));
              if (causative) return [];

              const direct = verbOnly(t[i + 1] ?? "");
              const pluralAfterA = (d === "a" || d === "an") && direct !== t[i + 1]; // "a cooks": a letter or a table cell, not a noun phrase
              if (direct && !pluralAfterA && !nouns.has(t[i + 2] ?? "")) return [`${d} ${t[i + 1]}`];
              // after an adjective any form; after a noun only the base form ("the school show"): "the bus stops" is a subject and its verb
              const next = t[i + 2] ?? "";
              const compound = nouns.has(t[i + 1] ?? "") && verbs.has(next) && (t[i + 3] === undefined || PREPOSITIONS.has(t[i + 3])) && !t.slice(0, i).some((x) => AUXILIARIES.has(x));
              const after = adjectives.has(t[i + 1] ?? "") || compound ? verbOnly(next) : undefined;
              return after && !nouns.has(t[i + 3] ?? "") ? [`${d} ${t[i + 1]} ${t[i + 2]}`] : [];
            })[0];
            if (hit) problems.push({ rule: POS_SENSE_RULE, file, id: ex.id, severity: "warning", message: `${f.field} "${sentence.trim()}": "${hit}" uses a word as a noun, but the vocab bank only has it as a verb, so the learner has not met this sense. Reword it, or give the word a noun entry (like v-rain-verb / v-show-noun) and teach it.` });
            // the other way (review PR 118): a noun-only entry used as a third-person verb right after he / she / it / a name ("It changes fast")
            const raw = sentence.replace(/[’]/g, "'").toLowerCase();
            const bases = (v: string) => [v.replace(/s$/, ""), ...(/(?:s|x|z|ch|sh|o)es$/.test(v) ? [v.replace(/es$/, "")] : [])].filter((b) => b !== v);
            const verbHit = [...raw.matchAll(THIRD_PERSON_VERB)].map((m) => m[1]).find((v) => !nounPlurals.has(v) && bases(v).some((b) => nouns.has(b) && !verbs.has(b)));
            if (verbHit) problems.push({ rule: POS_SENSE_RULE, file, id: ex.id, severity: "warning", message: `${f.field} "${sentence.trim()}": "${verbHit}" uses a word as a verb, but the vocab bank only has it as a noun, so the learner has not met this sense. Reword it, or give the word a verb entry (like v-rain-verb) and teach it.` });
          }
        }
      }
    }
  }
  return problems;
}

const SUBJECTS = `(?:i|you|he|she|it|we|they|${PROPER_NAMES.map((n) => n.toLowerCase()).join("|")})`;
const BUT_CLAUSE = new RegExp(`[a-z']\\s+but\\s+${SUBJECTS}\\s+[a-z']+`);
const missingComma = (s: string) => BUT_CLAUSE.test(s.replace(/[’]/g, "'").toLowerCase());

export function checkButComma(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        const texts: [string, string][] = [];
        if (ex.type === "grammar_note") {
          ex.examples.forEach((e, i) => texts.push([`examples[${i}].en`, e.en]));
          // the ✓ side of each "wrong ✗ → right ✓" pair
          for (const m of ex.bodyTh.matchAll(/→\s*([^✓✗→]+?)\s*✓/g)) texts.push(["bodyTh ✓", m[1]]);
        } else if (ex.type === "translate_th_en") texts.push(["accept[0]", ex.accept[0]]);
        for (const [field, text] of texts) {
          if (missingComma(text)) problems.push({ rule: BUT_COMMA_RULE, file, id: ex.id, severity: "warning", message: `${field} "${text}": but joins two clauses here, so it takes a comma before it ("The hotel is small, but it is clean"). No comma only between two words ("small but clean").` });
        }
      }
    }
  }
  return problems;
}

/** Thai word -> the English words a learner may choose. `not` = Thai prefixes that make it another word (น่ากลัว = scary). */
export const THAI_SYNONYMS: readonly { th: string; not: RegExp; en: readonly string[] }[] = [
  { th: "กลัว", not: /น่า(?:หวาด)?กลัว/g, en: ["afraid", "scared", "frightened"] },
];

export function checkThaiSynonymAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const taughtDay = new Map<string, number>();
  for (const [id, { day }] of ctx.taughtIn) {
    const word = ctx.bank.get(id)?.item.word.toLowerCase();
    if (word && !taughtDay.has(word)) taughtDay.set(word, day);
  }
  for (const { file, day, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        for (const family of THAI_SYNONYMS) {
          if (!ex.th.replace(family.not, "").includes(family.th)) continue;
          const used = new Set(ex.accept.flatMap((a) => tokenize(a)));
          if (!family.en.some((w) => used.has(w))) continue;
          const missing = family.en.filter((w) => (taughtDay.get(w) ?? Infinity) <= day && !used.has(w));
          if (missing.length) problems.push({ rule: THAI_SYNONYM_ACCEPT_RULE, file, id: ex.id, severity: "warning", message: `th "${ex.th}" has ${family.th}, which a learner may translate as ${family.en.join(" / ")}; accept has no answer with ${missing.map((w) => `"${w}"`).join(", ")} (taught by day ${day}). Add the answer(s).` });
        }
      }
    }
  }
  return problems;
}
