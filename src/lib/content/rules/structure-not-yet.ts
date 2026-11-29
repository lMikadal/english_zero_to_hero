// Rule "structure-not-yet" (WARNING): structures that the approved phase-3 outline (docs/CURRICULUM.md section 6) teaches later and that the
// word-level grammar gates cannot see. Each detector is narrow on purpose (a missed hit is cheaper than a noisy rule); "day 271" is the
// placeholder for phase 4 (not in the phase-3 outline). Structures that cannot be found cheaply (verb + to / bare infinitive patterns,
// "so / such", future "will" for decisions, noun clauses after "know / think") are NOT here: leave them to the reviewer.
import type { Problem } from "../loader";
import type { Exercise } from "../schema";
import { isParticipleLike } from "@/lib/answers/equivalents";
import type { RuleContext } from "./context";
import { checkedEnglish, isExtraAccept } from "./grammar-not-yet";
import { glossedWords } from "./learner-text";
import { surfaceForms, tokenize } from "./lexicon";

export const STRUCTURE_NOT_YET_RULE = "structure-not-yet";
export const PHASE_4_DAY = 271;

export type StructureHelpers = { nouns: ReadonlySet<string>; adjectives: ReadonlySet<string>; participles: ReadonlySet<string> };
export type StructureDetector = { id: string; day: number; what: string; test: (s: string, h: StructureHelpers) => boolean };

const PRON = "(?:i|you|he|she|it|we|they)";
const SUBJECT_BEFORE_MODAL = new RegExp(`\\b(?:${PRON}|[a-z]+)\\s+(?:could|couldn't|could not)\\s+(?!you\\b|i\\b|we\\b|he\\b|she\\b|they\\b)`);
const NOT_ING_VERB = new Set(["morning", "evening", "something", "anything", "everything", "nothing", "thing", "king", "ring", "spring", "wedding", "building", "meeting", "boring", "interesting", "amazing", "exciting", "surprising", "tiring", "relaxing", "terrifying"]);
const ADJ_PARTICIPLES = new Set(["married", "lost", "tired", "bored", "interested", "excited", "worried", "scared", "surprised", "crowded", "closed", "open", "born", "dressed", "broken", "finished", "used", "ready", "relaxed", "shocked", "pleased", "satisfied", "confused", "disappointed", "embarrassed", "frightened", "amazed"]);
const MANNER = /\b(?:quickly|slowly|carefully|quietly|loudly|happily|badly|easily|nicely|politely|angrily|sadly|safely|clearly|gently|bravely|kindly|softly|beautifully|perfectly|properly|noisily)\b/;
const PHRASAL = /\b(?:look(?:s|ed|ing)?\s+(?:for|after|up|forward)|turn(?:s|ed|ing)?\s+(?:on|off|up|down)|pick(?:s|ed|ing)?\s+up|give(?:s|n)?\s+up|gave\s+up|put(?:s|ting)?\s+(?:on|off|out|away)|take(?:s|n)?\s+(?:off|out|away)|took\s+(?:off|out|away)|find(?:s|ing)?\s+out|found\s+out|set(?:s|ting)?\s+up|carry\s+on|switch(?:es|ed)?\s+(?:on|off)|fill(?:s|ed)?\s+in|throw(?:s|n)?\s+away|threw\s+away)\b/;
const FUTURE_MARK = /\b(?:tomorrow|tonight|next\s+(?:week|month|year|weekend|summer|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|later|soon|this\s+(?:evening|weekend|afternoon)|on\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/;
const BY_NOT_AGENT = /^(?:by\s+(?:\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midnight|then|bus|train|car|boat|taxi|plane|bike|air|sea|hand|myself|yourself|himself|herself|itself|ourselves|themselves|the\s+(?:end|time|way|side|sea|river|lake|window|door)))/;

export const STRUCTURE_DETECTORS: readonly StructureDetector[] = [
  { id: "past-continuous", day: 176, what: "the past continuous (was / were + -ing)", test: (s) => [...s.matchAll(/\b(?:was|were|wasn't|weren't)\s+(?:not\s+|never\s+)?([a-z]{3,})ing\b/g)].some((m) => !NOT_ING_VERB.has(`${m[1]}ing`)) },
  { id: "there-was-will-be", day: PHASE_4_DAY, what: "there was / there were / there will be", test: (s) => /\bthere\s+(?:was|were|wasn't|weren't|will\s+be|won't\s+be)\b|\bthere'll\s+be\b/.test(s) },
  {
    id: "passive", day: 225, what: "the passive (be + past participle: made by, has been rescued, is grown)",
    test: (s, h) =>
      [...s.matchAll(/\b(?:is|are|was|were|been|being|be)\s+(?:not\s+)?([a-z]+)\s+(by\b[^.?!]*)/g)].some((m) => (h.participles.has(m[1]) || isParticipleLike(m[1])) && !BY_NOT_AGENT.test(m[2])) ||
      [...s.matchAll(/\b(?:has|have|had)\s+(?:not\s+|never\s+|just\s+|already\s+)*been\s+(?:(?:not|never|just|already|also)\s+)*([a-z]+)\b/g)].some((m) => (h.participles.has(m[1]) || isParticipleLike(m[1])) && !h.adjectives.has(m[1]) && !ADJ_PARTICIPLES.has(m[1]) && m[1] !== "been") ||
      [...s.matchAll(/\b(?:is|are|was|were)\s+(?:not\s+)?(made|built|written|sold|grown|invented|discovered)\b/g)].length > 0,
  },
  { id: "conditional-if", day: 190, what: "if / unless clauses (conditionals)", test: (s) => /(?<!\bas\s)(?<!\bwhat\s)\b(?:if|unless)\b/.test(s) && !/\b(?:asked|ask|asks|know|knows|knew)\s+(?:\w+\s+)?if\b/.test(s) },
  {
    id: "relative-clause", day: 239, what: "a relative clause (noun + who / which / that / where / whose + verb)",
    test: (s, h) => !s.trim().endsWith("?") && [...s.matchAll(/\b([a-z]+)\s+(?:,\s*)?(who|which|that|where|whose)\s+([a-z]+)/g)].some((m) => h.nouns.has(m[1]) && !(m[2] === "that" && /^(?:is|are|was|were)$/.test(m[3]) && false)),
  },
  { id: "reported-speech", day: PHASE_4_DAY, what: "reported speech (said that / told me / asked if)", test: (s) => /\b(?:said|says|say)\s+that\b|\btold\s+(?:me|him|her|us|them|you)\b|\basked\s+(?:(?:me|him|her|us|them|you)\s+)?(?:if|whether)\b/.test(s) },
  { id: "too-enough", day: 164, what: "too + adjective and adjective + enough", test: (s, h) => /\btoo\s+(?!much\b|many\b)[a-z]+/.test(s) || [...s.matchAll(/\b([a-z]+)\s+enough\b/g)].some((m) => h.adjectives.has(m[1])) },
  { id: "used-to", day: 177, what: "used to (past habit: I used to play)", test: (s) => /\bused\s+to\b/.test(s) },
  { id: "could-past-ability", day: 211, what: "could / couldn't / was able to for past ability", test: (s) => SUBJECT_BEFORE_MODAL.test(s) || /\b(?:was|were)\s+able\s+to\b/.test(s) },
  {
    id: "would-other", day: 204, what: "would / 'd outside would like (conditionals, habits)",
    test: (s) => [...s.matchAll(/\bwould(?:n't|\s+not)?\s+([a-z]+)(?:\s+([a-z]+))?/g)].some((m) => !(m[1] === "like" || m[1] === "love" || ((/^(?:you|i|he|she|we|they|it)$/.test(m[1])) && (m[2] === "like" || m[2] === "love")))) ||
      [...s.matchAll(/\b(?:i|you|he|she|we|they)'d\s+([a-z]+)/g)].some((m) => m[1] !== "like" && m[1] !== "love"),
  },
  { id: "might-may-shall", day: 260, what: "might / may / shall (possibility, offers)", test: (s) => /\bmight\b|\bshall\b/.test(s) || /\bmay\b/.test(s) },
  { id: "verb-ing", day: 183, what: "verb + -ing (enjoy / stop / finish + -ing)", test: (s) => [...s.matchAll(/\b(?:enjoy|enjoys|enjoyed|stop|stops|stopped|finish|finishes|finished)\s+([a-z]{3,}ing)\b/g)].some((m) => !NOT_ING_VERB.has(m[1])) },
  { id: "adverb-manner", day: 170, what: "adverbs of manner (-ly: quickly, slowly, carefully)", test: (s) => MANNER.test(s) },
  { id: "as-as", day: 220, what: "as ... as (as tall as)", test: (s) => /\bas\s+[a-z]+\s+as\b/.test(s) },
  { id: "present-continuous-future", day: 198, what: "the present continuous for a future arrangement (I am meeting Ann on Friday)", test: (s) => /\b(?:am|is|are|'m|'re)\s+(?!going\b)(?:not\s+)?[a-z]{3,}ing\b/.test(s) && FUTURE_MARK.test(s) && !/\bgoing\s+to\b/.test(s) },
  { id: "past-perfect", day: PHASE_4_DAY, what: "the past perfect (had + past participle)", test: (s, h) => [...s.matchAll(/\bhad\s+(?:(?:never|already|just|not|also|ever)\s+)*([a-z]+)\b/g)].some((m) => m[1] !== "to" && (h.participles.has(m[1]) && !h.nouns.has(m[1])) && /^(?:been|gone|seen|eaten|done|taken|written|given|finished|visited|left|made|arrived|started|lost|forgotten|worked|played|lived)$/.test(m[1])) },
  { id: "contracted-perfect", day: 151, what: "'s / 've before a past participle (He's been, I've seen)", test: (s) => /\b(?:he|she|it|there|that|who|what|where|i|you|we|they)'(?:s|ve)\s+(?:never\s+|already\s+|just\s+|not\s+|also\s+)?(?:been|gone|seen|eaten|written|taken|given|driven|ridden|spoken|swum|sung|drawn|forgotten|flown|done)\b/.test(s) },
  { id: "have-got", day: PHASE_4_DAY, what: "have got / has got", test: (s) => /\b(?:have|has|haven't|hasn't)\s+(?:not\s+)?got\b|\b(?:i|you|we|they|he|she|it)'(?:ve|s)\s+(?:not\s+)?got\b/.test(s) },
  { id: "phrasal-verb", day: 253, what: "a phrasal verb (look for, turn on, pick up, give up ...)", test: (s) => PHRASAL.test(s) },
  { id: "question-tag", day: PHASE_4_DAY, what: "a question tag (..., isn't it? ..., don't you?)", test: (s) => /,\s*(?:isn't|aren't|wasn't|weren't|don't|doesn't|didn't|haven't|hasn't|won't|can't|couldn't|shouldn't|wouldn't|is|are|do|does|did|has|have)\s+(?:it|he|she|you|we|they|i|there)\s*\?\s*$/.test(s.trim()) },
  { id: "it-adj-to", day: PHASE_4_DAY, what: "It is + adjective + to + verb (It is easy to learn)", test: (s, h) => [...s.matchAll(/\bit(?:'s|\s+is|\s+was)\s+(?:not\s+|very\s+|so\s+)?([a-z]+)\s+to\s+(?!(?:the|a|an|my|your|his|her|our|their|this|that|these|those|me|him|us|them|it|you|school|home|bed|work)\b)[a-z]+/g)].some((m) => h.adjectives.has(m[1])) },
];

/** The detectors that fire on one sentence (apostrophes folded, lower case). */
export function structuresIn(text: string, h: StructureHelpers): StructureDetector[] {
  const out = new Set<StructureDetector>();
  for (const raw of text.replace(/[’]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    // "May" the month is capital in mid-sentence; only a sentence-initial "May I / we / you" or a lower-case "may" is the modal
    const marked = raw.trim().replace(/(?<=\S\s)\bMay\b/g, "maymonth").replace(/^May\b(?!\s+(?:I|we|you|he|she|they)\b)/, "maymonth");
    const s = marked.toLowerCase();
    if (!s) continue;
    for (const d of STRUCTURE_DETECTORS) if (d.test(s, h)) out.add(d);
  }
  return [...out];
}

function helpersOf(ctx: RuleContext): StructureHelpers {
  const nouns = new Set<string>(), adjectives = new Set<string>(), participles = new Set<string>(["been", "gone"]);
  for (const { item } of ctx.bank.values()) {
    const forms = surfaceForms(item);
    if (item.pos === "noun") for (const f of forms) nouns.add(f);
    if (item.pos === "adjective") for (const f of forms) adjectives.add(f);
    if (item.pos === "verb") {
      const pp = item.forms?.pastParticiple;
      if (pp) for (const x of pp.toLowerCase().split("/")) participles.add(x.trim());
      else for (const f of forms) if (/ed$/.test(f) && f !== item.word.toLowerCase()) participles.add(f);
    }
  }
  return { nouns, adjectives, participles };
}

export function checkStructureNotYet(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const h = helpersOf(ctx);
  const report = (file: string, id: string, day: number, where: string, text: string) => {
    for (const d of structuresIn(text, h)) {
      if (day >= d.day) continue;
      problems.push({
        rule: STRUCTURE_NOT_YET_RULE, file, id, severity: "warning",
        message: `${where} "${text}" uses ${d.what}, taught on day ${d.day === PHASE_4_DAY ? `${d.day} (phase 4, not in the phase-3 outline)` : d.day}; this is day ${day}. Rewrite it, or explain it in the \`glossary\` of a read_passage.`,
      });
    }
  };
  for (const [id, { day }] of ctx.taughtIn) {
    const entry = ctx.bank.get(id);
    entry?.item.examples.forEach((ex, i) => report(entry.file, id, day, `examples[${i}]`, ex.en));
  }
  for (const { file, day, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises as Exercise[]) {
        if (ex.type === "grammar_note") continue;
        const glossed = new Set(glossedWords(ex).flatMap(tokenize));
        for (const f of checkedEnglish(ex)) {
          if (f.drill || f.bilingual || isExtraAccept(ex, f.field)) continue;
          if (glossed.size > 0 && tokenize(f.text).some((t) => glossed.has(t))) continue;
          report(file, ex.id, day, f.field, f.text);
        }
      }
    }
  }
  return problems;
}
