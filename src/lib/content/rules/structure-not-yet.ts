// Rule "structure-not-yet" (WARNING): structures that the approved phase-3 outline (docs/CURRICULUM.md section 6) teaches later and that the
// word-level grammar gates cannot see. Each detector is narrow on purpose (a missed hit is cheaper than a noisy rule); since week 39b every
// phase-4 structure sits on its real day from the approved phase-4 outline (docs/CURRICULUM.md 7.3; the constants below). Structures that cannot be found cheaply (verb + to / bare infinitive patterns,
// "so / such", future "will" for decisions, noun clauses after "know / think") are NOT here: leave them to the reviewer.
// Conditionals (if / unless) and the present continuous for the future were detectors here until weeks 28-29; they are now ERROR gates of grammar-not-yet; so are would beyond would like (204) and could / was able to (211) since weeks 30-31,
// and where / whose relatives (246) and the phrasal verbs of the bank (253 / 254, one gate per entry) since weeks 36-37, and might / may (260) since week 38.
import type { Problem } from "../loader";
import type { Exercise } from "../schema";
import { isParticipleLike } from "@/lib/answers/equivalents";
import type { RuleContext } from "./context";
import { checkedEnglish, isExtraAccept } from "./grammar-not-yet";
import { glossedWords } from "./learner-text";
import { surfaceForms, tokenize } from "./lexicon";
import { PROPER_NAMES } from "./allowlists";

const NAMES = new Set(PROPER_NAMES.map((n) => n.toLowerCase()));

export const STRUCTURE_NOT_YET_RULE = "structure-not-yet";
export const PHASE_4_DAY = 271;
/** The real days of the phase-4 structures (approved outline, docs/CURRICULUM.md 7.3). Each detector waits for its own week. */
export const PAST_PERFECT_DAY = 274;
export const PERFECT_PASSIVE_DAY = 282;
export const REPORTED_STATEMENTS_DAY = 288;
export const REPORTED_QUESTIONS_DAY = 295;
export const REPORTED_COMMANDS_DAY = 296;
export const IT_ADJ_TO_DAY = 310;
export const THIRD_CONDITIONAL_DAY = 316;
export const SHOULD_HAVE_DAY = 323;
export const PERFECT_MODALS_DAY = 330;
export const NON_DEFINING_DAY = 331;
export const SHALL_DAY = 344;
export const QUESTION_TAGS_DAY = 345;
/** A structure the course never uses as a model (CURRICULUM 7.6: have got is only named on a card; a bare quoted command is a style error). */
export const NEVER_DAY = 366;

export type StructureHelpers = { nouns: ReadonlySet<string>; adjectives: ReadonlySet<string>; participles: ReadonlySet<string> };
export type StructureDetector = { id: string; day: number; what: string; test: (s: string, h: StructureHelpers) => boolean };

const ADJ_PARTICIPLES = new Set(["married", "lost", "tired", "bored", "interested", "excited", "worried", "scared", "surprised", "crowded", "closed", "open", "born", "dressed", "broken", "finished", "used", "ready", "relaxed", "shocked", "pleased", "satisfied", "confused", "disappointed", "embarrassed", "frightened", "amazed"]);
const BY_NOT_AGENT = /^(?:by\s+(?:\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midnight|then|bus|train|car|boat|taxi|plane|bike|air|sea|hand|myself|yourself|himself|herself|itself|ourselves|themselves|the\s+(?:end|time|way|side|sea|river|lake|window|door)))/;

const perfectParticiple = (w: string, h: StructureHelpers) => h.participles.has(w) || (isParticipleLike(w) && !h.nouns.has(w));

export const STRUCTURE_DETECTORS: readonly StructureDetector[] = [
  { id: "there-was-will-be", day: PHASE_4_DAY, what: "there was / there were / there will be", test: (s) => /\bthere\s+(?:was|were|wasn't|weren't|will\s+be|won't\s+be)\b|\bthere'll\s+be\b/.test(s) },
  {
    id: "passive", day: PERFECT_PASSIVE_DAY, what: "the perfect passive (has / have been + past participle: has been rescued); the present (225) and past (232) passive are error gates of grammar-not-yet",
    test: (s, h) =>
      [...s.matchAll(/\b(?:been|being|be)\s+(?:not\s+)?([a-z]+)\s+(by\b[^.?!]*)/g)].some((m) => (h.participles.has(m[1]) || isParticipleLike(m[1])) && !BY_NOT_AGENT.test(m[2])) ||
      [...s.matchAll(/\b(?:has|have|had)\s+(?:not\s+|never\s+|just\s+|already\s+)*been\s+(?:(?:not|never|just|already|also)\s+)*([a-z]+)\b/g)].some((m) => (h.participles.has(m[1]) || isParticipleLike(m[1])) && !h.adjectives.has(m[1]) && !ADJ_PARTICIPLES.has(m[1]) && m[1] !== "been"),
  },
  {
    id: "non-defining-relative", day: NON_DEFINING_DAY, what: "a non-defining relative clause (a comma + who / which: My friend, who lives in Chiang Mai, ...)",
    test: (s, h) => !s.trim().endsWith("?") && [...s.matchAll(/\b([a-z]+)\s*,\s*(?:who|which)\s+[a-z]/g)].some((m) => h.nouns.has(m[1]) || NAMES.has(m[1])),
  },
  { id: "reported-speech", day: REPORTED_STATEMENTS_DAY, what: "reported speech (said that / told me (that) + a clause)", test: (s) => /\b(?:said|says|say)\s+that\b|\btold\s+(?:me|him|her|us|them|you)\s+(?:that|i|you|he|she|it|we|they)\b/.test(s) },
  { id: "reported-question", day: REPORTED_QUESTIONS_DAY, what: "a reported question (asked (me) if / whether)", test: (s) => /\basked\s+(?:(?:me|him|her|us|them|you)\s+)?(?:if|whether)\b/.test(s) },
  // only "told + person + (not) to": "asked us to write" is the ordinary verb pattern ask + person + to (phase 3), not the reported-command card
  { id: "reported-command", day: REPORTED_COMMANDS_DAY, what: "a reported command (told me to / told him not to)", test: (s) => /\btold\s+(?:me|him|her|us|them|you)\s+(?:not\s+)?to\s+[a-z]/.test(s) },
  { id: "bare-quote-command", day: NEVER_DAY, what: "a bare reported command (The referee says stop: use a verb, The referee stops the match)", test: (s) => /\b(?:referee|teacher|coach|police|guard|doctor|boss|manager)\s+(?:says|said)\s+(?:stop|go|wait|run|sit|stand)\b/.test(s) },
  // might / may (260) are an ERROR gate of grammar-not-yet since week 38 (modals-deduction); shall (offers, suggestions) stays phase 4
  { id: "shall", day: SHALL_DAY, what: "shall for offers and suggestions (Shall we go? Shall I help you?)", test: (s) => /\bshall\b/.test(s) },
  {
    id: "third-conditional", day: THIRD_CONDITIONAL_DAY, what: "would / wouldn't have + past participle (the third conditional: I would have gone)",
    test: (s, h) => [...s.matchAll(/\b(?:would|wouldn't|i'd|you'd|he'd|she'd|we'd|they'd)\s+(?:not\s+)?have\s+([a-z]+)\b/g)].some((m) => perfectParticiple(m[1], h)),
  },
  {
    id: "should-have", day: SHOULD_HAVE_DAY, what: "should / shouldn't have + past participle (a regret about the past: You should have visited Mali)",
    test: (s, h) => [...s.matchAll(/\b(?:should|shouldn't)\s+(?:not\s+)?have\s+([a-z]+)\b/g)].some((m) => perfectParticiple(m[1], h)),
  },
  {
    id: "perfect-modal", day: PERFECT_MODALS_DAY, what: "a perfect modal for a guess about the past (must have been, might have gone, can't have seen); week 38 teaches deduction about now only (He must be tired)",
    test: (s, h) => [...s.matchAll(/\b(?:must|mustn't|might|mightn't|may|can't|cannot|could|couldn't)\s+(?:not\s+)?have\s+([a-z]+)\b/g)].some((m) => perfectParticiple(m[1], h)),
  },
  { id: "past-perfect", day: PAST_PERFECT_DAY, what: "the past perfect (had + past participle)", test: (s, h) => [...s.matchAll(/\bhad\s+(?:(?:never|already|just|not|also|ever)\s+)*([a-z]+)\b/g)].some((m) => m[1] !== "to" && (h.participles.has(m[1]) && !h.nouns.has(m[1])) && /^(?:been|gone|seen|eaten|done|taken|written|given|finished|visited|left|made|arrived|started|lost|forgotten|worked|played|lived)$/.test(m[1])) },
  { id: "contracted-perfect", day: 151, what: "'s / 've before a past participle (He's been, I've seen)", test: (s) => /\b(?:he|she|it|there|that|who|what|where|i|you|we|they)'(?:s|ve)\s+(?:never\s+|already\s+|just\s+|not\s+|also\s+)?(?:been|gone|seen|eaten|written|taken|given|driven|ridden|spoken|swum|sung|drawn|forgotten|flown|done)\b/.test(s) },
  { id: "have-got", day: NEVER_DAY, what: "have got / has got", test: (s) => /\b(?:have|has|haven't|hasn't)\s+(?:not\s+)?got\b|\b(?:i|you|we|they|he|she|it)'(?:ve|s)\s+(?:not\s+)?got\b/.test(s) },
  { id: "question-tag", day: QUESTION_TAGS_DAY, what: "a question tag (..., isn't it? ..., don't you?)", test: (s) => /,\s*(?:isn't|aren't|wasn't|weren't|don't|doesn't|didn't|haven't|hasn't|won't|can't|couldn't|shouldn't|wouldn't|is|are|do|does|did|has|have)\s+(?:it|he|she|you|we|they|i|there)\s*\?\s*$/.test(s.trim()) },
  { id: "it-adj-to", day: IT_ADJ_TO_DAY, what: "It is + adjective + to + verb (It is easy to learn)", test: (s, h) => [...s.matchAll(/\bit(?:'s|\s+is|\s+was)\s+(?:not\s+|very\s+|so\s+)?([a-z]+)\s+to\s+(?!(?:the|a|an|my|your|his|her|our|their|this|that|these|those|me|him|us|them|it|you|school|home|bed|work)\b)[a-z]+/g)].some((m) => h.adjectives.has(m[1])) },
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
        message: `${where} "${text}" uses ${d.what}, ${d.day === NEVER_DAY ? "never used as a model in this course" : `taught on day ${d.day}`}; this is day ${day}. Rewrite it, or explain it in the \`glossary\` of a read_passage.`,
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
