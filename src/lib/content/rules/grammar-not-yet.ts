// Rule "grammar-not-yet": a word FORM may need a grammar point that is taught later than the word itself.
// The taught-words rule treats an inflected form as the same word ("lives" counts as "live", which is right for the
// vocabulary question "has the learner met this word?"), so it cannot see that "He lives ..." needs the Present Simple
// third-person -s, which the curriculum teaches in week 6. That is a different question (a grammar gate, a first
// allowed DAY per form, with its own advice), so it is a separate rule and taught-words stays about words.
//
// GRAMMAR_NOT_BEFORE is the explicit table (form -> first allowed day, taken from docs/CURRICULUM.md section 4:
// week 5 = days 29-35 "have/has", week 6 = days 36-42 "Present Simple"). On top of it, the regular third-person -s of every
// verb entry of the vocab bank (lives, loves, works, ...) is gated at THIRD_PERSON_S_DAY.
// Checked: learner-facing English of every exercise (not sound drills, not bilingual question texts) and the examples of
// vocab entries (on the day they are taught). A form is allowed in an exercise whose read_passage `glossary` lists it.
// Skipped on purpose: a form right after a determiner or number ("their lives", "two works") reads as a noun, and a word
// that also has a noun entry in the bank ("play") gets no generated form. ERROR, except entries marked severity "warning".
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { ALWAYS_ALLOWED, PROPER_NAMES } from "./allowlists";
import { glossedWords, learnerEnglish, type LearnerField } from "./learner-text";
import type { Exercise } from "../schema";
import { surfaceForms, tokenize } from "./lexicon";
import { phrasalEntries, phrasalTokens, phrasalUses, type PhrasalEntry } from "./phrasal";
import { hasMightMay, hasMustCantDeduction } from "./deduction";
import { PARTICIPLES, isParticipleLike } from "@/lib/answers/equivalents";

export const GRAMMAR_NOT_YET_RULE = "grammar-not-yet";

/** Present Simple week (docs/CURRICULUM.md: week 6 = days 36-42). */
export const THIRD_PERSON_S_DAY = 36;

/** Week 7 (docs/CURRICULUM.md: days 43-49 "daily routine, adverbs of frequency"): the frequency adverbs are taught on day 44. */
export const FREQUENCY_ADVERB_DAY = 44;

/** Week 8 (docs/CURRICULUM.md: days 50-56 "time, days, months"): telling the time on day 50, at / on / in on day 51. */
export const CLOCK_TIME_DAY = 50;
export const TIME_PREPOSITION_DAY = 51;

/** Week 10 (phase 2): the present continuous on day 64, its questions and negatives on day 65. */
export const PRESENT_CONTINUOUS_DAY = 64;
export const CONTINUOUS_QUESTION_DAY = 65;

/** Week 11 (phase 2): was / were on day 71, regular -ed on day 72, did / didn't on day 73; irregular past forms come in week 12 (day 78). */
export const PAST_BE_DAY = 71;
export const PAST_REGULAR_DAY = 72;
export const PAST_DID_DAY = 73;
export const PAST_IRREGULAR_DAY = 78;

/**
 * Irregular Past Simple forms of bank verbs and the first day each is allowed (week 12 teaches them in sets; a form of a set not yet
 * taught stays gated). put / cost / cut / read keep their spelling (see SAME_FORM_PAST) and "left" is also the adjective, so they are
 * not here. The last six (got up, woke up, drew, sold, taught, spoke) are taught on day 89 (week 13).
 */
export const IRREGULAR_PAST_DAYS: Readonly<Record<string, number>> = {
  went: 78, had: 78, saw: 78, came: 78, ate: 78, drank: 78, took: 78, bought: 78,
  made: 79, gave: 79, wrote: 79, met: 79, ran: 79, swam: 79, said: 79, paid: 79,
  drove: 81, rode: 81, slept: 81, sat: 81, stood: 81,
  found: 82, wore: 82, sang: 82,
  got: 89, woke: 89, drew: 89, sold: 89, taught: 89, spoke: 89,
};
export const IRREGULAR_PAST: readonly string[] = Object.keys(IRREGULAR_PAST_DAYS);

/** Verbs whose past looks like the base: only a past time word in the same sentence shows the past use. Taught on day 79 (read /red/). */
export const SAME_FORM_PAST: readonly string[] = ["read", "put", "cost"];
export const SAME_FORM_PAST_DAY = 79;
const PAST_TIME_WORDS = new Set(["yesterday", "last", "ago"]);

/** Week 13 (phase 2): can / can't (ability) on day 85; requests (Can I / Can we / Can you ... please / Could) on day 86. */
export const CAN_ABILITY_DAY = 85;
export const CAN_REQUEST_DAY = 86;

/** Week 14 (phase 2): comparatives -er and than on day 92, more + adjective and better / worse on day 93; superlatives are not taught before day 106 (outline docs/CURRICULUM.md). */
export const COMPARATIVE_DAY = 92;
export const COMPARATIVE_MORE_DAY = 93;
export const SUPERLATIVE_DAY = 106;
/** Week 16 (phase 2): will / won't / 'll for predictions, promises and decisions on day 107. */
export const WILL_DAY = 107;
/** Week 17 (phase 2): should / shouldn't on day 113, must / mustn't on day 114, have to / don't have to on day 115. */
export const SHOULD_DAY = 113;
export const MUST_DAY = 114;
export const HAVE_TO_DAY = 115;
/** "had to" and "will have to": taught on day 130 (week 19, the tense review day) with their own card. */
export const HAVE_TO_PAST_FUTURE_DAY = 130;
/** Week 19 (phase 2): would like (would, I'd like, Would you like ...?) on day 127. */
export const WOULD_LIKE_DAY = 127;
/** Week 20 (phase 2): question word order on day 134, which / whose on day 135, how often / long / far / old ... on day 136. */
export const QUESTION_WORDS_DAY = 134;
export const WHICH_WHOSE_DAY = 135;
export const HOW_QUESTIONS_DAY = 136;
/** Week 21 (phase 2): next to / in front of / across / over on day 141, along / through / into / down / straight (directions) on day 142. */
export const PREP_PLACE_DAY = 141;
export const DIRECTIONS_DAY = 142;
/** Phase 3: present perfect (have / has + past participle) on day 151, questions and short answers on 155, just / already / yet on 156, been vs gone on 157. */
export const PRESENT_PERFECT_DAY = 151;
export const PP_QUESTION_DAY = 155;
export const JUST_ALREADY_YET_DAY = 156;
export const BEEN_GONE_DAY = 157;
/** Week 24 (phase 3): for / since with a duration 162, present perfect vs past simple (finished vs unfinished time) 163, too / enough 164. Week 25: manner adverbs 170. */
export const FOR_SINCE_DAY = 162;
export const PP_VS_PAST_DAY = 163;
export const TOO_ENOUGH_DAY = 164;
export const ADVERB_MANNER_DAY = 170;
/** Week 26 (phase 3): past continuous (was / were + -ing, when / while) 176, used to 177. Week 27: verb + -ing / to patterns 183, a few / a little 184, so / because 185. */
export const PAST_CONTINUOUS_DAY = 176;
export const USED_TO_DAY = 177;
export const GERUND_DAY = 183;
export const FEW_LITTLE_DAY = 184;
export const SO_BECAUSE_DAY = 185;
/**
 * Week 28 (phase 3): the zero conditional (if + present, present) 190, time clauses about the future (when / before / after + present) 191.
 * Week 29: the first conditional (if / unless + present, will) 197, the present continuous for a fixed future arrangement 198.
 * Older and therefore NOT gated: "when + present" for a general truth (day 114 "when the light is red", day 183 "when it is hot"),
 * "when + past" (days 169-189), before / after + a noun (day 46), and "asked if / know if" (indirect questions, left to structure-not-yet).
 */
export const ZERO_CONDITIONAL_DAY = 190;
export const TIME_CLAUSES_DAY = 191;
export const FIRST_CONDITIONAL_DAY = 197;
export const PC_FUTURE_DAY = 198;
/**
 * Week 30 (phase 3): the second conditional (if + past, would) 204, "If I were you" (were with I / he / she / it) 205, the card about
 * joining two clauses with ", but" 206 (a card id only: the WORD but is vocabulary, v-but, taught on day 40, so taught-words is its gate
 * in lessons and checkpoints; there is no form gate for it).
 * Week 31: could / couldn't for past ability and was / were able to 211, -ed / -ing adjectives 212 (a card id only: the adjectives are
 * vocabulary, so taught-words is their gate). Older and NOT gated: would like (127), Could you / Could I ...? requests (86).
 */
export const SECOND_CONDITIONAL_DAY = 204;
export const IF_I_WERE_DAY = 205;
export const BUT_DAY = 206;
export const COULD_ABLE_DAY = 211;
export const ED_ING_DAY = 212;
/**
 * Week 32 (phase 3): make / do collocations 218 (a card id only: make soup, make a mistake, do homework, do the laundry are older), both / either /
 * neither / nor 219 (new words: taught-words is their word gate, the entries below make the card required), as ... as 220.
 * Week 33: the present passive (is / are + past participle, by + agent) 225. The perfect passive stays in structure-not-yet (phase 4).
 */
export const MAKE_DO_DAY = 218;
export const BOTH_EITHER_DAY = 219;
export const AS_AS_DAY = 220;
export const PASSIVE_PRESENT_DAY = 225;
/** Week 34: the past passive (was / were + past participle, by + agent) 232; passive questions (Is it made of wood? When was the bridge built?) 233. */
export const PASSIVE_PAST_DAY = 232;
export const PASSIVE_QUESTION_DAY = 233;
/**
 * Week 35: relative clauses with who / which / that. 239 = the subject relative (the man who lives here, the bus that goes to the market);
 * 240 = the object relative (the cake that Rose made, the man who we met). The zero relative ("the cake Rose made") cannot be found cheaply
 * and is not gated; non-defining relatives (phase 4) are a warning of structure-not-yet.
 */
export const RELATIVE_DAY = 239;
export const OBJECT_RELATIVE_DAY = 240;
/**
 * Week 36: relative clauses with where (the place where we met) and whose (the woman whose bag is red) 246 (a warning of structure-not-yet until
 * then, an error gate since). Week 37: the phrasal verbs of the bank, each gated until the day its entry is taught; the entries of day 253 belong
 * to the card "phrasal-verbs-1" (look for, turn on / off, pick up, give up), the later ones to "phrasal-verbs-2" (put on, take off: an object between
 * verb and particle). The older two-word verbs (wake up, get up: days 43-45) stay vocabulary chunks and are not gated.
 */
export const RELATIVE_WHERE_WHOSE_DAY = 246;
export const PHRASAL_VERBS_1_DAY = 253;
export const PHRASAL_VERBS_2_DAY = 254;
/**
 * Week 38: deduction and possibility 260: might / may (It might rain. He may be at home) and must be / can't be + a state, a noun phrase or a name
 * (He must be tired. It can't be the cat). must for rules (You must be careful, day 114) and can't for ability (day 85) are older and stay free;
 * the perfect modals (must have been) are phase 4 (structure-not-yet). Day 261 reviews the conditionals with the older card ids (no new structure).
 */
export const MODALS_DEDUCTION_DAY = 260;
/**
 * Phase 4 (docs/CURRICULUM.md 7.3). Week 39b: there was / were / will be (+ questions and negatives) 271, reflexive pronouns 272. Week 40: the past
 * perfect (had / 'd + past participle, with before / after / by the time, already) 274, and 275 the story card that sets it against the past simple
 * with when ("When we arrived, the bus had left"). there is / are (120) and "was there" as a place ("Leo was there") are older and free;
 * "introduce yourself" / "about yourself" are instruction chunks since day 1 and are free.
 */
export const THERE_WAS_DAY = 271;
export const REFLEXIVES_DAY = 272;
export const PAST_PERFECT_DAY = 274;
export const PAST_PERFECT_STORY_DAY = 275;
/** there was / were / will be (and the negatives, there'll), or a question that opens with Was / Were / Will there. */
export const hasThereWasWillBe = (s: string): boolean =>
  /\bthere\s+(?:was|were|wasn't|weren't|will\s+(?:not\s+)?be|won't\s+be)\b|\bthere'll\s+be\b/.test(s) || /^\W*(?:was|were|wasn't|weren't)\s+there\b|^\W*(?:will|won't)\s+there\s+be\b/.test(s.trim());
/** A reflexive pronoun; "yourself" right after introduce / about is the older instruction chunk. */
export const hasReflexive = (s: string): boolean =>
  /\b(?:myself|himself|herself|itself|ourselves|yourselves|themselves)\b/.test(s) || /(?<!\b(?:introduce|about)\s)\byourself\b/.test(s);
const PP_ADVERBS = "(?:(?:not|never|already|just|ever|also|all|only|recently)\\s+)*";
/**
 * had / hadn't / pronoun + 'd (+ adverbs) + a past participle of the bank, or a question that opens with Had / Hadn't + subject + participle.
 * After 'd a participle spelled like its base verb (come, run, put, read) may be "would" ("I'd come with you"): pass the bases to skip it.
 */
export function hasPastPerfect(s: string, participles: ReadonlySet<string>, bases: ReadonlySet<string> = new Set()): boolean {
  const ok = (w: string | undefined) => w !== undefined && participles.has(w);
  for (const m of s.matchAll(new RegExp(`\\b(had|hadn't|i'd|you'd|he'd|she'd|it'd|we'd|they'd)\\s+${PP_ADVERBS}([a-z]+)\\b`, "g"))) if (ok(m[2]) && !(m[1].endsWith("'d") && bases.has(m[2]))) return true;
  const q = new RegExp(`^\\W*(?:had|hadn't)\\s+(?:i|you|he|she|it|we|they|the\\s+[a-z]+|[a-z]+)\\s+${PP_ADVERBS}([a-z]+)\\b`).exec(s.trim());
  return ok(q?.[1]);
}
/**
 * Phase 4 weeks 41-42 (docs/CURRICULUM.md 7.3): the present perfect continuous 281 (have / has been + verb-ing, How long have you been ...?), the perfect
 * passive 282 (has / have been + past participle, in the news; was a warning of structure-not-yet), reported statements 288 (said (that) / told + person
 * (that) + a clause; was the error rule reported-speech-not-yet and a warning of structure-not-yet) and 289 the time and place words that shift in a
 * report (that day, the next day, the day before, the previous week). says / say + a clause (Ray says a calm life is a good life) is present-tense
 * reporting, used since phase 2, and stays free; so do a direct quote (He said: "...") and said + a noun (said sorry, said hello).
 */
export const PP_CONTINUOUS_DAY = 281;
export const PERFECT_PASSIVE_DAY = 282;
export const REPORTED_STATEMENTS_DAY = 288;
export const REPORTED_TIME_PLACE_DAY = 289;
/** ever / never between have and been is the experience "have been skiing" (= gone skiing), not the continuous. */
const PPC_FILLER = new Set(["not", "just", "already", "also", "always", "really", "still", "you", "i", "he", "she", "it", "we", "they", "the", "my", "your", "his", "her", "our", "their", "a", "an"]);
/** have / has (+ subject in a question, + not / just ...) + been + the -ing form of a bank verb: "I have been learning", "How long have you been waiting?". */
export function hasPresentPerfectContinuous(s: string, ingForms: ReadonlySet<string>): boolean {
  const t = s.replace(/[’]/g, "'").toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) ?? [];
  for (let i = 0; i < t.length; i++) {
    const w = t[i];
    if (!/^(?:have|has|haven't|hasn't)$/.test(w) && !/^[a-z]+'(?:ve|s)$/.test(w)) continue;
    for (let j = i + 1; j <= i + 4 && j < t.length; j++) {
      if (t[j] === "been") {
        const ing = t[j + 1] ?? "";
        if ((ingForms.has(ing) || ing === "raining" || ing === "snowing") && !NOT_A_VERB_ING.has(ing)) return true;
        break;
      }
      // a name or a noun of one word may be the subject of a question (Has Mali been ...?); ever / never mean the experience (been skiing)
      if (t[j] === "ever" || t[j] === "never" || t[j] === "to" || t[j] === "had") break;
      if (!PPC_FILLER.has(t[j]) && j > i + 2) break;
    }
  }
  return false;
}
/** Participle-shaped words that are adjectives after "has been" (He has been tired, She has been married for years): not a perfect passive. */
export const PERFECT_PASSIVE_ADJECTIVES: ReadonlySet<string> = new Set(["married", "lost", "tired", "bored", "interested", "excited", "worried", "scared", "surprised", "crowded", "closed", "open", "born", "dressed", "broken", "finished", "used", "ready", "relaxed", "shocked", "pleased", "satisfied", "confused", "disappointed", "embarrassed", "frightened", "amazed", "been"]);
/** has / have / had (or 's / 've) (+ not / just ...) + been + a past participle of the bank that is not an adjective: "The library has been repaired". */
export function hasPerfectPassive(s: string, participles: ReadonlySet<string>, adjectives: ReadonlySet<string>): boolean {
  return [...s.replace(/[’]/g, "'").toLowerCase().matchAll(/\b(?:has|have|had|hasn't|haven't|hadn't|[a-z]+'s|[a-z]+'ve)\s+(?:(?:not|never|just|already|also|recently)\s+)*been\s+(?:(?:not|never|just|already|also|recently)\s+)*([a-z]+)\b/g)]
    .some((m) => (participles.has(m[1]) || isParticipleLike(m[1])) && !adjectives.has(m[1]) && !PERFECT_PASSIVE_ADJECTIVES.has(m[1]));
}
const REPORT_PRONOUNS = new Set(["i", "you", "he", "she", "it", "we", "they", "there"]);
const REPORT_OBJECTS = new Set(["me", "him", "her", "us", "them", "you"]);
const REPORT_DETS = new Set(["the", "my", "your", "his", "her", "our", "their", "a", "an", "this", "these", "those"]);
const REPORT_AUX = new Set(["am", "is", "are", "was", "were", "isn't", "aren't", "wasn't", "weren't", "have", "has", "had", "haven't", "hasn't", "hadn't", "do", "does", "did", "don't", "doesn't", "didn't",
  "will", "won't", "would", "wouldn't", "can", "can't", "cannot", "could", "couldn't", "must", "should", "might", "may", "always", "never", "often", "usually", "sometimes", "also", "just", "already", "still", "really"]);
/**
 * A reported statement: said (to + person) (that) + a clause, or told + a person (that) + a clause. A clause is a subject (a pronoun, there, a name, or a
 * determiner + one or two words) and then a verb (a finite form of the bank or an auxiliary), or a pronoun with a contraction (he'd, she's, they're).
 * A comma, a colon or a quotation mark right after said is a direct quote and is not read; says / say are never read.
 */
export function hasReportedStatement(s: string, finite: ReadonlySet<string>, names: ReadonlySet<string> = NAME_WORDS): boolean {
  const low = s.replace(/[’]/g, "'").toLowerCase();
  for (const m of low.matchAll(/\b(said|told)\b/g)) {
    const rest = low.slice(m.index! + m[0].length);
    if (/^\s*[,:;"“”]/.test(rest)) continue;
    const t = (rest.split(/[,.;:!?"“”()]/)[0].match(/[a-z]+(?:'[a-z]+)?/g) ?? []);
    let i = 0;
    const object = () => {
      if (REPORT_OBJECTS.has(t[i] ?? "") || names.has(t[i] ?? "")) { i += 1; return true; }
      if (REPORT_DETS.has(t[i] ?? "") && t[i + 1] !== undefined && finite.has(t[i + 2] ?? "") === false && !REPORT_PRONOUNS.has(t[i + 1])) { i += 2; return true; }
      return false;
    };
    if (m[1] === "told") { if (!object()) continue; }
    else if (t[0] === "to") { i = 1; if (!object()) continue; }
    if (t[i] === "that") i += 1;
    const w = t[i] ?? "";
    if (/^(?:i|you|he|she|it|we|they|there)'(?:d|ll|s|re|m|ve)$/.test(w)) return true;
    const isVerb = (x: string | undefined) => x !== undefined && (finite.has(x) || REPORT_AUX.has(x));
    if ((REPORT_PRONOUNS.has(w) || names.has(w)) && isVerb(t[i + 1])) return true;
    if (REPORT_DETS.has(w) && (isVerb(t[i + 2]) || (t[i + 2] !== undefined && !isVerb(t[i + 2]) && isVerb(t[i + 3])))) return true;
  }
  return false;
}
/** The time and place expressions that shift in a report told later (today -> that day, tomorrow -> the next day, yesterday -> the day before). */
export const SHIFTED_TIME = /\b(?:the\s+(?:next|following|previous)\s+(?:day|week|month|year|morning|afternoon|evening|night)|the\s+(?:day|week|month|year|night)\s+(?:before|after)|that\s+(?:day|night|morning|afternoon|evening|week))\b/;
/**
 * Phase 4 weeks 43-44 (docs/CURRICULUM.md 7.3): reported questions 295 (asked (+ person) if / whether / a question word + a clause, and the indirect
 * questions Do you know where ...? / Can you tell me ...? / I wonder if ... / I don't know where ...; was a warning of structure-not-yet), reported
 * commands 296 (told + person + (not) to, asked + person + not to; was a warning of structure-not-yet; ask + person + to, "asked us to write", is the
 * phase-3 verb pattern and stays free), although / however 302 (the words) and purpose 303 (in order to + verb, so that + a clause; the plain to of
 * purpose, "I went to the shop to buy milk", is old and free). Not read: a direct quote after asked, an embedded question of phase 3 that is not in
 * the list (find out how planes fly, tell them where they can eat, I am not sure where Ann is), a question word + to (Do you know how to swim?).
 */
export const REPORTED_QUESTIONS_DAY = 295;
export const REPORTED_COMMANDS_DAY = 296;
export const ALTHOUGH_HOWEVER_DAY = 302;
export const PURPOSE_DAY = 303;
const W43_NAMES = PROPER_NAMES.map((n) => n.toLowerCase()).join("|");
/** The person after asked / told: a pronoun, a name, or a determiner + one word (the nurse, my boss). */
export const SPEECH_OBJECT = `(?:me|him|her|us|them|you|${W43_NAMES}|(?:the|my|your|his|her|our|their)\\s+[a-z]+)`;
/** The verbs that open an indirect question (Do you know ..., Can you tell me ..., I wonder ..., I don't know ...). */
export const INDIRECT_INTRO = `(?:(?:do|does|did)\\s+(?:you|he|she|we|they|${W43_NAMES})\\s+know|(?:can|could)\\s+you\\s+tell\\s+(?:me|us)|\\bi\\s+wonder|(?:don't|do\\s+not|doesn't|does\\s+not|didn't|did\\s+not)\\s+know)`;
const REPORTED_QUESTION = new RegExp(`\\basked\\s+(?:${SPEECH_OBJECT}\\s+)?(?:if|whether|where|what|when|why|how|who|which)\\s+[a-z]`);
const INDIRECT_QUESTION = new RegExp(`${INDIRECT_INTRO}\\s+(?:where|what|when|why|how|who|which|if|whether)\\s+(?!to\\b)[a-z]`);
/** asked (+ person) if / where ... + a clause (a reported question), lower case. */
export const hasReportedQuestion = (s: string): boolean => REPORTED_QUESTION.test(s);
/** Do you know where ... / Can you tell me ... / I wonder if ... / I don't know where ... + a clause (an indirect question), lower case. */
export const hasIndirectQuestion = (s: string): boolean => INDIRECT_QUESTION.test(s);
const NOT_A_COMMAND_VERB = "(?:the|a|an|my|your|his|her|our|their|this|that|these|those|me|him|us|them|it|school|work|bed|town|church|hospital|class)";
const REPORTED_COMMAND = new RegExp(`\\btold\\s+${SPEECH_OBJECT}\\s+(?:not\\s+)?to\\b(?!\\s+${NOT_A_COMMAND_VERB}\\b)|\\basked\\s+${SPEECH_OBJECT}\\s+not\\s+to\\b(?!\\s+${NOT_A_COMMAND_VERB}\\b)`);
/** told + person + (not) to (also with the verb left out: "told him not to."), asked + person + not to; lower case. */
export const hasReportedCommand = (s: string): boolean => REPORTED_COMMAND.test(s);
const PURPOSE_SUBJECT = `(?:i|you|he|she|it|we|they|everyone|everybody|nobody|people|${W43_NAMES}|(?:the|my|your|his|her|our|their)\\s+[a-z]+)`;
/** in order to + verb, or so that + a subject (so that he can ...): the purpose card of day 303; "so that day" and "so ... that" are not read. */
export const hasPurposeLink = (s: string): boolean => /\bin\s+order\s+to\s+[a-z]/.test(s) || new RegExp(`\\bso\\s+that\\s+${PURPOSE_SUBJECT}\\b`).test(s);
/**
 * Phase 4 weeks 45-46 (docs/CURRICULUM.md 7.3): despite / in spite of 309 (the words), It is + adjective + to 310 (was a warning of structure-not-yet),
 * the third conditional 316 (would / wouldn't / would not + have + past participle; was a warning of structure-not-yet) and its spoken regret forms 317
 * (would've, pronoun'd + have + past participle). Not read: Nice to meet you (a fixed chunk of day 1, no It), It is time to go (a noun), too / enough + to
 * (day 164), next to / close to + a place, would have + a noun (the second conditional: I would have a robot).
 */
export const DESPITE_DAY = 309;
export const IT_ADJ_TO_DAY = 310;
export const THIRD_CONDITIONAL_DAY = 316;
export const THIRD_CONDITIONAL_REGRET_DAY = 317;
const IT_ADJ_MOD = "(?:(?:not|very|so|really|quite|always|often|usually|sometimes|never)\\s+)?";
const IT_ADJ_FOR = "(?:for\\s+[a-z]+(?:\\s+[a-z]+)?\\s+)?";
/** It is / was / 's / will be (+ not / very) + an adjective of the bank (+ for + someone) + to + a verb of the bank, and the question Is it ... to ...? (lower case). */
export function hasItAdjTo(s: string, adjectives: ReadonlySet<string>, verbs: ReadonlySet<string>): boolean {
  const re = new RegExp(`\\b(?:it(?:'s|\\s+is|\\s+was|\\s+isn't|\\s+wasn't|\\s+will\\s+be|\\s+would\\s+be)|(?:is|was|isn't|wasn't)\\s+it)\\s+${IT_ADJ_MOD}([a-z]+)\\s+${IT_ADJ_FOR}to\\s+([a-z]+)`, "g");
  return [...s.matchAll(re)].some((m) => adjectives.has(m[1]) && verbs.has(m[2]));
}
/** would / wouldn't / would not + have + a past participle (the third conditional), lower case. */
export const hasThirdConditional = (s: string, participles: ReadonlySet<string>): boolean =>
  [...s.matchAll(/\bwould(?:n't|\s+not)?\s+have\s+(?:never\s+|not\s+|already\s+)?([a-z]+)\b/g)].some((m) => participles.has(m[1]) || PARTICIPLES.has(m[1]));
/** would've / wouldn't've and pronoun'd + have + a past participle: the spoken forms of the regret card (317), lower case. */
export const hasThirdConditionalContracted = (s: string, participles: ReadonlySet<string>): boolean =>
  [...s.matchAll(/\b(?:would(?:n't)?'ve|(?:i|you|he|she|it|we|they)'d\s+have)\s+(?:never\s+|not\s+|already\s+)?([a-z]+)\b/g)].some((m) => participles.has(m[1]) || PARTICIPLES.has(m[1]));
/**
 * Phase 4 weeks 47-48 (docs/CURRICULUM.md 7.3; were warnings of structure-not-yet): should / shouldn't have + past participle 323 (a regret or a
 * criticism about the past), wish + a clause 324 (I wish I had / knew / could, I wish I had + participle, If only ...), must / might / may / can't /
 * could (+ not) have + past participle 330 (a guess about the past) and a comma + who / which / where / whose after a noun or a name 331 (a
 * non-defining relative). Not read: should / must / might have + a noun (You should have a ticket, She might have a cold), wish + person + noun
 * (I wish you a good trip: old since day 187), wish to, questions (Leo, who is that?), a comma + where in a question (Excuse me, where is ...?).
 */
export const SHOULD_HAVE_DAY = 323;
export const WISH_DAY = 324;
export const PERFECT_MODALS_DAY = 330;
export const NON_DEFINING_DAY = 331;
const PERFECT_ADVERB = "(?:never\\s+|not\\s+|already\\s+|just\\s+|really\\s+)?";
const isParticiple = (w: string, participles: ReadonlySet<string>) => participles.has(w) || PARTICIPLES.has(w);
/** should / shouldn't / should not have + a past participle, should've / shouldn't've, and the question Should I have + participle (lower case). */
export const hasShouldHave = (s: string, participles: ReadonlySet<string>): boolean =>
  [...s.matchAll(new RegExp(`\\b(?:should(?:n't)?(?:\\s+not)?\\s+have|should(?:n't)?'ve|should(?:n't)?\\s+(?:i|you|he|she|it|we|they)\\s+have)\\s+${PERFECT_ADVERB}([a-z]+)\\b`, "g"))].some((m) => isParticiple(m[1], participles));
/** must / might / may / can't / cannot / could (+ n't / not) + have + a past participle, and must've / might've / could've (lower case). */
export const hasPerfectModal = (s: string, participles: ReadonlySet<string>): boolean =>
  [...s.matchAll(new RegExp(`\\b(?:(?:must|mustn't|might|mightn't|may|can't|cannot|could|couldn't)(?:\\s+not)?\\s+have|(?:must|might|could)(?:n't)?'ve)\\s+${PERFECT_ADVERB}([a-z]+)\\b`, "g"))].some((m) => isParticiple(m[1], participles));
const WISH_SUBJECT = `(?:i|you|he|she|it|we|they|there|${PROPER_NAMES.map((n) => n.toLowerCase()).join("|")}|(?:the|my|your|his|her|our|their)\\s+[a-z]+)`;
const WISH_PAST = new Set(["was", "were", "wasn't", "weren't", "had", "hadn't", "'d", "could", "couldn't", "would", "wouldn't", "did", "didn't"]);
/** wish / wishes / wished (+ that) + a subject + a past form or could / would (I wish I had more time, I wish I could swim), and If only + a subject. */
export function hasWishClause(s: string, pastForms: ReadonlySet<string>): boolean {
  if (new RegExp(`\\bif\\s+only\\s+${WISH_SUBJECT}\\b`).test(s)) return true;
  const re = new RegExp(`\\bwish(?:es|ed)?\\s+(?:that\\s+)?${WISH_SUBJECT}(?:\\s+|(?='d))('d|[a-z']+)`, "g");
  return [...s.matchAll(re)].some((m) => WISH_PAST.has(m[1]) || pastForms.has(m[1]));
}
/** wish / wishes / wished or If only before a clause: the past after them is unreal (a wish about now or a regret), not past time. Shared by the rules that read tense. */
export const hasUnrealWishLead = (s: string): boolean => /\b(?:wish(?:es|ed)?|if\s+only)\b/i.test(s);
/**
 * Phase 4 weeks 49-50 (docs/CURRICULUM.md 7.3): have / get something done 337 (have / has / had / get / got + a noun phrase (a determiner or a
 * possessive + one or two words, or it / them) + a past participle: I had my hair cut, Did you get it fixed?), be / get used to + a noun, a pronoun,
 * an adjective + noun or verb-ing 338 (I am used to the heat, You will get used to it, She is getting used to driving), suggestions 344 (shall,
 * Let's, Why don't we + verb?, How about + verb-ing?; shall was a warning of structure-not-yet) and question tags 345 (a comma + an auxiliary (+ n't)
 * + a pronoun + ? at the end: It is cold, isn't it?; was a warning of structure-not-yet). Not read: the present perfect (I have finished the work),
 * questions that start with have (Have the children eaten?), have + a noun (I have a friend called Tom), used to + a base verb (a past habit, 177)
 * and the passive is used to + verb (This knife is used to cut bread), Why don't you ...? (also a real question), How about you / lunch?
 */
export const HAVE_SOMETHING_DONE_DAY = 337;
export const BE_USED_TO_DAY = 338;
export const SUGGESTIONS_DAY = 344;
export const QUESTION_TAGS_DAY = 345;
/** Week 51: the opinion paragraph card (In my opinion, First, Also, However, For example, In conclusion). A card id only: its phrases are words of the bank, so it has no gate. */
export const OPINION_PARAGRAPH_DAY = 351;
const CAUSATIVE_VERBS = new Set(["have", "has", "had", "having", "get", "gets", "got", "getting"]);
const NP_START = new Set(["my", "your", "his", "her", "our", "their", "its", "the", "a", "an", "this", "that", "these", "those", "some", "all", ...PROPER_NAMES.map((n) => n.toLowerCase())]);
const NP_STOP = new Set(["to", "and", "or", "but", "of", "in", "at", "on", "for", "with", "from", "by", "i", "you", "he", "she", "we", "they", "it", "is", "are", "am", "was", "were", "be", "been",
  "not", "will", "would", "can", "could", "should", "must", "so", "because", "when", "if", "then", "after", "before"]);
/** Participles that name a thing (a cat called Tom, a dog named Max), not something done to it. */
const NAMING_PARTICIPLES = new Set(["called", "named"]);
const QUESTION_WORDS = new Set(["what", "where", "when", "why", "how", "who", "which"]);
/** have / get + a noun phrase + a past participle (the causative), in one clause (lower case; commas end a clause). */
export function hasCausative(s: string, participles: ReadonlySet<string>): boolean {
  for (const clause of s.split(/[,;:]/)) {
    const t = tokenize(clause);
    for (let i = 0; i < t.length; i++) {
      if (!CAUSATIVE_VERBS.has(t[i])) continue;
      if (["have", "has", "had"].includes(t[i]) && (i === 0 || QUESTION_WORDS.has(t[i - 1]))) continue; // Have the children eaten? Where has it gone?
      const pp = (w: string | undefined) => !!w && isParticiple(w, participles) && !NAMING_PARTICIPLES.has(w);
      if ((t[i + 1] === "it" || t[i + 1] === "them") && pp(t[i + 2])) return true;
      if (!NP_START.has(t[i + 1] ?? "")) continue;
      for (let j = i + 2; j <= i + 4 && j < t.length; j++) {
        if (NP_STOP.has(t[j])) break;
        if (j >= i + 3 && pp(t[j])) return true;
      }
    }
  }
  return false;
}
const BE_WORDS = new Set(["am", "is", "are", "was", "were", "be", "been", "being"]);
const GET_WORDS = new Set(["get", "gets", "got", "getting", "gotten"]);
const USED_TO_ADVERBS = new Set(["not", "never", "really", "quite", "already", "still", "now", "completely", "slowly", "so", "very", "more", "all", "just"]);
const SUBJECT_WORDS = new Set(["i", "you", "he", "she", "it", "we", "they", ...PROPER_NAMES.map((n) => n.toLowerCase())]);
const USED_TO_OBJECT_START = new Set(["the", "a", "an", "my", "your", "his", "her", "our", "their", "its", "this", "that", "these", "those", "it", "them", "me", "him", "us", "you", "some", "all", "people", "life"]);
/** A name's / noun's before (not ...) used / getting / got is "is" (Emma's not used to it, Leo's getting used to it): tokenize drops a possessive 's. */
export const expandIsBeforeUsed = (s: string): string =>
  s.replace(/[’]/g, "'").replace(/\b([a-z]+)'s(?=\s+(?:(?:not|never|really|quite|already|still|now|just|so|very)\s+)*(?:used|getting)\b)/gi, "$1 is");
/** be / get (+ not, really ...) used to + a noun phrase, a pronoun, an adjective or verb-ing (lower case). */
export function hasBeUsedTo(s: string, objects: ReadonlySet<string>, bases: ReadonlySet<string> = new Set()): boolean {
  const t = tokenize(expandIsBeforeUsed(s));
  for (let i = 0; i < t.length - 2; i++) {
    if (t[i] !== "used" || t[i + 1] !== "to") continue;
    let k = i - 1;
    while (k >= 0 && USED_TO_ADVERBS.has(t[k])) k--;
    const beOrGet = BE_WORDS.has(t[k] ?? "") || GET_WORDS.has(t[k] ?? "") || (SUBJECT_WORDS.has(t[k] ?? "") && BE_WORDS.has(t[k - 1] ?? "")); // Are you used to ...?
    const next = t[i + 2];
    const adjectiveNoun = !bases.has(next) && objects.has(t[i + 3] ?? ""); // used to spicy food (an adjective the bank does not list)
    if (beOrGet && (USED_TO_OBJECT_START.has(next) || objects.has(next) || SUBJECT_WORDS.has(next) || adjectiveNoun)) return true;
  }
  return false;
}
/** Why don't we + a base verb (a suggestion; Why don't you ...? is also a real question and is not read). */
export const hasWhyDontWe = (s: string, verbs: ReadonlySet<string>): boolean => {
  const t = tokenize(s);
  return t.some((w, i) => w === "why" && t[i + 1] === "do" && t[i + 2] === "not" && t[i + 3] === "we" && verbs.has(t[i + 4] ?? ""));
};
/** How about + verb-ing (How about going to the beach?); How about you / lunch? is older and free. */
export const hasHowAboutIng = (s: string, ingForms: ReadonlySet<string>): boolean => {
  const t = tokenize(s);
  return t.some((w, i) => w === "how" && t[i + 1] === "about" && ingForms.has(t[i + 2] ?? ""));
};
/** A question tag at the end of a sentence: a comma + an auxiliary (+ n't) + a pronoun + ? (lower case; a dialogue label and quotes are ignored). */
export const QUESTION_TAG = /,\s*((?:is|are|am|was|were|do|does|did|have|has|had|can|could|will|would|shall|should|must|might)(?:n't)?|won't|shan't|can't)\s+(it|he|she|you|we|they|i|there)\s*\?["”'’]?\s*$/;
export const hasQuestionTag = (s: string): boolean => QUESTION_TAG.test(s.replace(/[’]/g, "'").trim());
const ND_PRONOUN = new Set(["who", "which", "where", "whose"]);
/** A comma + who / which / where / whose + the start of a clause after a noun of the bank or a name, in a sentence that is not a question (lower case). */
export function hasNonDefiningRelative(s: string, nouns: ReadonlySet<string>, verbs: ReadonlySet<string>, names: ReadonlySet<string> = NAME_WORDS): boolean {
  if (s.trim().endsWith("?")) return false;
  const t = s.replace(/[’]/g, "'").toLowerCase().match(/[a-z]+(?:'[a-z]+)?|[,:;?]/g) ?? [];
  for (let i = 2; i < t.length - 1; i++) {
    if (!ND_PRONOUN.has(t[i]) || t[i - 1] !== ",") continue;
    const prev = t[i - 2];
    if (!(nouns.has(prev) || names.has(prev))) continue;
    // the clause starts with a verb, an auxiliary, a subject or a determiner ("who lives", "where Mali lives", "whose mother"), not "which or that"
    const next = t[i + 1];
    if (verbs.has(next) || REL_AUX.has(next) || REL_SUBJECT.has(next) || REL_DET.has(next) || names.has(next) || nouns.has(next)) return true;
  }
  return false;
}
const SPEECH_BEFORE_WHERE = /^(?:ask|asks|asked|tell|tells|told)$/;
/**
 * A relative clause with where / whose after a noun of the bank: "the place where we met", "the town where Ray was born", "the woman whose bag is red".
 * Not read: where / whose questions (no noun before them: "Where is the bank?", "Whose bag is this?"), a comma or a colon before them ("Excuse me,
 * where ...", "Ann, whose bag ...", "My town, where I was born, ...": non-defining), an indirect question after ask / tell + a noun
 * ("Ask the driver where the bus stops"), and where / whose with no clause after them.
 */
export function hasWhereWhoseRelative(s: string, nouns: ReadonlySet<string>, verbs: ReadonlySet<string>, names: ReadonlySet<string> = NAME_WORDS): boolean {
  const t = s.replace(/[’]/g, "'").toLowerCase().match(/[a-z]+(?:'[a-z]+)?|[,:;"“”()/]/g) ?? [];
  for (let i = 1; i < t.length; i++) {
    const w = t[i];
    if (w !== "where" && w !== "whose") continue;
    if (!nouns.has(t[i - 1])) continue;
    if (t.slice(Math.max(0, i - 4), i - 1).some((x) => SPEECH_BEFORE_WHERE.test(x))) continue;
    const next = t[i + 1] ?? "";
    if (w === "whose" ? nouns.has(next) || REL_DET.has(next) : REL_SUBJECT.has(next) || names.has(next) || REL_DET.has(next) || (nouns.has(next) && (verbs.has(t[i + 2] ?? "") || REL_AUX.has(t[i + 2] ?? "")))) return true;
  }
  return false;
}
/** as + one word + as ("as tall as", "as fast as you can"); "works as a doctor" has no second as. */
export const hasAsAs = (s: string): boolean => /\bas\s+[a-z]+\s+as\b/.test(s);
/** Participle-shaped words that are adjectives after be ("The shop is closed", "Dan is married", "Mali was born"): never a passive by themselves. */
export const ADJECTIVE_PARTICIPLES: ReadonlySet<string> = new Set(["married", "lost", "tired", "bored", "interested", "excited", "worried", "scared", "surprised", "crowded", "closed", "open", "born", "dressed", "broken", "finished", "ready", "relaxed", "shocked", "pleased", "satisfied", "confused", "disappointed", "embarrassed", "frightened", "amazed", "annoyed", "damaged", "furnished", "fried", "injured", "skilled", "allowed", "called", "done", "gone", "locked", "hurt"]);
/** am / is / are (+ not / adverb) + a past participle of a bank verb that is not an adjective; with by + agent any participle counts. */
export function hasPresentPassive(s: string, participles: ReadonlySet<string>, adjectives: ReadonlySet<string>): boolean {
  return hasPassiveAfter(s, "am|is|are|isn't|aren't|'s|'re", participles, adjectives);
}
/** was / were (+ not / adverb) + a past participle, the same reading as the present passive: "The bridge was built", not "I was tired" or "Mali was born". */
export function hasPastPassive(s: string, participles: ReadonlySet<string>, adjectives: ReadonlySet<string>): boolean {
  return hasPassiveAfter(s, "was|were|wasn't|weren't", participles, adjectives);
}
function hasPassiveAfter(s: string, be: string, participles: ReadonlySet<string>, adjectives: ReadonlySet<string>): boolean {
  for (const m of s.matchAll(new RegExp(String.raw`\b(?:${be})\s+(?:not\s+)?(?:(?:always|usually|often|sometimes|never|also|still|just|first|then)\s+)?([a-z]+)\b(\s+by\s+(?!bus\b|train\b|car\b|boat\b|taxi\b|plane\b|bike\b|hand\b|the\s+(?:sea|river|lake|window|door)\b)[a-z]+)?`, "g"))) {
    if (!participles.has(m[1])) continue;
    if (m[2] !== undefined && m[1] !== "born") return true;
    if (!adjectives.has(m[1]) && !ADJECTIVE_PARTICIPLES.has(m[1])) return true;
  }
  return false;
}
/** A question with be (is / are / was / were) + subject (one to three words) + a past participle of a bank verb that is not an adjective: "Is it made of wood?", "When was the bridge built?". */
export function hasPassiveQuestion(s: string, participles: ReadonlySet<string>, adjectives: ReadonlySet<string>): boolean {
  if (!/\?["”']?\s*$/.test(s)) return false;
  const t = s.match(/[a-z']+/g) ?? [];
  const BE = new Set(["is", "are", "isn't", "aren't", "was", "were", "wasn't", "weren't"]);
  for (let i = 0; i < t.length; i++) {
    if (!BE.has(t[i])) continue;
    for (let k = 2; k <= 4 && i + k < t.length; k++) {
      const subject = t.slice(i + 1, i + k);
      if (subject.some((w) => BE.has(w) || w === "not")) break;
      const w = t[i + k];
      if (participles.has(w) && !adjectives.has(w) && !ADJECTIVE_PARTICIPLES.has(w)) return true;
    }
  }
  return false;
}
const NAME_WORDS: ReadonlySet<string> = new Set(PROPER_NAMES.map((n) => n.toLowerCase()));
const REL_SUBJECT = new Set(["i", "you", "he", "she", "it", "we", "they"]);
const REL_DET = new Set(["the", "a", "an", "my", "your", "his", "her", "our", "their", "this", "these", "those", "some", "many"]);
/** Nouns that take a "that" clause of their own (the news that ..., the idea that ...): that is not a relative pronoun after them. */
const COMPLEMENT_NOUNS = new Set(["news", "idea", "fact", "hope", "hopes", "reason", "feeling", "chance", "sign", "truth", "promise", "message", "story", "word"]);
/** A word before the "noun" that shows it is a verb (I hope that, to promise that, will plan that). */
const VERB_LEAD = new Set([...REL_SUBJECT, "to", "will", "would", "can", "could", "should", "must", "do", "does", "did", "not", "don't", "doesn't", "didn't", "also", "really"]);
const SPEECH = /^(?:tell|tells|told|ask|asks|asked|show|shows|showed|teach|teaches|taught|remind|reminds|reminded|promise|promised|warn|warned|give|gives|gave)$/;
const REL_AUX = new Set(["is", "are", "was", "were", "has", "have", "had", "can", "can't", "cannot", "could", "couldn't", "will", "won't", "would", "should", "must", "does", "did", "do", "doesn't", "didn't", "don't", "isn't", "aren't", "wasn't", "weren't", "always", "usually", "often", "sometimes", "never", "also", "still", "just", "really"]);
/**
 * The relative clauses with who / which / that in one lower-case sentence: "subject" (the man who lives here) or "object" (the cake that Rose made).
 * Not read: question words (Who is that?), that as a determiner or pronoun (that book, I like that), so / such ... that, so that,
 * a noun complement (the news that ...), a comma before the pronoun (non-defining, a warning of structure-not-yet).
 */
const REPORT_TIME_WORDS = new Set(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "day", "week", "month", "year", "morning", "afternoon", "evening", "night", "yesterday", "today", "tonight"]);
/** said / told (me) + a time word + that: "He said on Monday that he was busy" is a reported statement, not a relative clause after "Monday". */
export const isReportingThat = (t: readonly string[], i: number): boolean =>
  t[i] === "that" && REPORT_TIME_WORDS.has(t[i - 1] ?? "") && t.slice(Math.max(0, i - 5), i - 1).some((x) => /^(?:said|says|say|told|tells|tell)$/.test(x));
export function relativeClauses(s: string, nouns: ReadonlySet<string>, verbs: ReadonlySet<string>, names: ReadonlySet<string> = NAME_WORDS): ("subject" | "object")[] {
  const t = s.replace(/[’]/g, "'").toLowerCase().match(/[a-z]+(?:'[a-z]+)?|_{3}|[,:;"“”()/]/g) ?? []; // punctuation and a fill_blank gap stay tokens: "Leo's cousin: Which ...", "subject: Who ..."
  const out: ("subject" | "object")[] = [];
  for (let i = 1; i < t.length; i++) {
    const w = t[i];
    if (w !== "who" && w !== "which" && w !== "that") continue;
    if (isReportingThat(t, i)) continue;
    const prev = t[i - 1];
    if (!nouns.has(prev) || prev === ",") continue;
    if (w === "that" && (COMPLEMENT_NOUNS.has(prev) || t.slice(0, i).some((x) => x === "so" || x === "such"))) continue;
    if (VERB_LEAD.has(t[i - 2] ?? "") || names.has(t[i - 2] ?? "")) continue;
    if (w === "that" && t.slice(Math.max(0, i - 4), i - 1).some((x) => SPEECH.test(x)) && !verbs.has(t[i + 1] ?? "") && !REL_AUX.has(t[i + 1] ?? "")) {
      // "I gave the boy that book", "tell the man that he ..." unless the next word is a verb (the man that lives ...)
      continue;
    }
    const next = t[i + 1] ?? "";
    if (next === "___") { out.push("subject"); continue; } // "The man who ___ a beard": the gap is the verb
    if (w === "that" && nouns.has(next) && !REL_DET.has(next) && !verbs.has(t[i + 2] ?? "") && !REL_AUX.has(t[i + 2] ?? "")) continue; // that book (a determiner)
    if (REL_SUBJECT.has(next) || names.has(next) || REL_DET.has(next) || (nouns.has(next) && (verbs.has(t[i + 2] ?? "") || REL_AUX.has(t[i + 2] ?? "")))) out.push("object");
    else if (verbs.has(next) || REL_AUX.has(next)) out.push("subject");
  }
  return out;
}
/** would / wouldn't / 'd + a verb that is not like / love ("I would buy", "What would you buy?", "I'd go"); "would like", "What would Nan like?" are older. */
export const hasWouldBeyondLike = (s: string): boolean =>
  [...s.matchAll(/\bwould(?:n't|\s+not)?\s+([a-z]+)(?:\s+([a-z]+))?/g)].some((m) => !(m[1] === "like" || m[1] === "love" || m[2] === "like" || m[2] === "love")) ||
  [...s.matchAll(/\b(?:i|you|he|she|we|they|it)'d\s+([a-z]+)/g)].some((m) => m[1] !== "like" && m[1] !== "love");
/** if I / he / she / it were: the unreal "were" (we / you / they were is the plain past form). */
export const hasUnrealWere = (s: string): boolean => /\bif\s+(?:i|he|she|it)\s+(?:were|weren't)\b/.test(s);
/** could / couldn't after a subject (not the request "Could you / I / we ...?") and was / were able to. */
export const hasPastAbility = (s: string): boolean =>
  /\b(?!(?:and|or|use|word|words)\b)[a-z]+\s+(?:could|couldn't|could\s+not)\s+(?!you\b|i\b|we\b|he\b|she\b|they\b)/.test(s) || /\b(?:was|were|wasn't|weren't)\s+(?:not\s+)?able\s+to\b/.test(s);
/** A future time expression: with it, "am / is / are + verb-ing" is the present continuous for the future. Shared with rule "future-arrangement". */
export const FUTURE_MARK = /\b(?:tomorrow|tonight|next\s+[a-z]+|later|soon|this\s+(?:evening|weekend|afternoon)|on\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/;
/** -ing words that are not a verb in progress after "be": "The party is this evening", "It is interesting". */
const NOT_A_VERB_ING = new Set(["morning", "evening", "thing", "something", "anything", "nothing", "everything", "interesting", "boring", "exciting", "amazing", "surprising", "tiring", "building", "wedding", "ceiling", "spring", "during", "king", "ring", "string", "wing", "willing", "missing", "lightning", "ceiling"]);
const BE_ING = new RegExp(`\\b(?:am|is|are|'m|'re|'s|isn't|aren't)\\s+(?:(?:i|you|he|she|it|we|they|${PROPER_NAMES.map((n) => n.toLowerCase()).join("|")})\\s+)?(?:not\\s+)?([a-z]{3,}ing)\\b`, "g");
/** The verb-ing words of a present continuous in `s` (lower case): after am / is / are (+ a subject in a question) (+ not); never "going" (going to / going home is older). With `ingForms`, only those words count. */
export function presentContinuousVerbs(s: string, ingForms?: ReadonlySet<string>): string[] {
  return [...s.matchAll(BE_ING)].map((m) => m[1]).filter((w) => w !== "going" && !NOT_A_VERB_ING.has(w) && (!ingForms || ingForms.has(w) || w === "raining" || w === "snowing"));
}
/** The present continuous with a future time expression and no "going to": "I am meeting Ann on Friday". */
export const isPresentContinuousFuture = (s: string, ingForms?: ReadonlySet<string>): boolean => presentContinuousVerbs(s, ingForms).length > 0 && FUTURE_MARK.test(s) && !/\bgoing\s+to\b/.test(s);
const CLAUSE_NAMES = PROPER_NAMES.map((n) => n.toLowerCase()).join("|");
/** The subject that opens a clause after a conjunction: a subject pronoun, a cast name, or a determiner + one noun. */
export const CLAUSE_SUBJECT = `(?:(?:i|you|he|she|it|we|they|${CLAUSE_NAMES})|(?:the|my|your|his|her|our|their|a|an)\\s+[a-z]+)`;
const INDIRECT_IF = /\b(?:say|says|said|asked|ask|asks|know|knows|knew|wonder|wonders|sure|see|check|tell|tells|told)\s+(?:(?:me|him|her|us|them|you|[a-z]+)\s+)?if\b/;
/** "if" that opens a condition (not "as if", "what if", "asked if", "know if"). */
export const hasConditionIf = (s: string): boolean => /(?<!\bas\s)(?<!\bwhat\s)\bif\b/.test(s) && !INDIRECT_IF.test(s);
// "will" / "going to" as the future of a verb, not as a word a lesson objective talks about ("Use will and going to when you talk about school", day 108)
const FUTURE_AUX = /\b(?:will|won't)\s+(?!and\b|or\b|when\b)[a-z]|'ll\s|\bgoing\s+to\s+(?!and\b|or\b|when\b)[a-z]/;
/** before / after + a subject + a finite verb ("before I eat", "after the bus arrives"); "after lunch", "look after it" and "after the bus stop" are not clauses. */
export function hasBeforeAfterClause(s: string, finite: ReadonlySet<string>): boolean {
  for (const m of s.matchAll(new RegExp(`\\b(?:before|after)\\s+(${CLAUSE_SUBJECT})\\s+([a-z']+)`, "g"))) {
    const nounSubject = /\s/.test(m[1]); // "the bus": the next word is a verb only when it is marked (arrives, arrived, is)
    if (finite.has(m[2]) && (!nounSubject || /(?:s|ed)$/.test(m[2]) || /^(?:is|are|was|were|has|had|does|did|can|will)$/.test(m[2]))) return true;
  }
  return false;
}
/** when + a subject + a present verb in a sentence about the future (will / 'll / going to): "I will call you when I arrive". */
export const hasFutureWhenClause = (s: string): boolean => new RegExp(`\\bwhen\\s+${CLAUSE_SUBJECT}\\s+(?!will\\b|was\\b|were\\b|did\\b|had\\b)[a-z']+`).test(s) && FUTURE_AUX.test(s);
/** Manner adverbs that lesson titles and objectives have used since week 8 as plain collocations ("Ask politely", "say it clearly"): never gated. */
const LEXICAL_ADVERBS: ReadonlySet<string> = new Set(["politely", "clearly"]);
/**
 * Irregular participles that differ from the past form, and the first day each is allowed (like IRREGULAR_PAST_DAYS). Participles that equal the past form
 * (bought, made, had, met, paid, found, sent ...) and the regular -ed ones are NOT here: only the structure "have + participle" (day 151) gates them.
 */
export const PARTICIPLE_DAYS: Readonly<Record<string, number>> = {
  been: 151, seen: 152, done: 152, eaten: 152, flown: 152, taken: 153, written: 153, given: 153, ridden: 155, gone: BEEN_GONE_DAY,
  // week 24 (day 162: driven, spoken, worn practised in for / since sentences about work) and week 25 (forgotten 169 narratives, drunk 170, sung and drawn 171 biographies, swum 172 sport)
  driven: 162, spoken: 162, worn: 162, forgotten: 169, drunk: 170, sung: 171, drawn: 171, swum: 172,
};
/** Week 18 (phase 2): there is / there are on day 120, some / any on day 121, much / many / a lot of on day 122. */
export const THERE_DAY = 120;
export const SOME_ANY_DAY = 121;
export const MUCH_MANY_DAY = 122;

/** Week 15 (phase 2): going to + verb on day 99, its questions and negatives on day 100, want / need / like to + verb on day 101. */
export const GOING_TO_DAY = 99;
export const GOING_TO_QUESTION_DAY = 100;
export const INFINITIVE_WANT_DAY = 101;
const WANT_VERBS = new Set(["want", "wants", "wanted", "need", "needs", "needed", "like", "likes", "liked", "hope", "hopes", "hoped", "hate", "hates", "hated", "love", "loves", "loved"]);

/**
 * The grammar structures a grammar_note can explain (`structures` ids) and the first day each is allowed. Every gate below
 * names one of them. Add an id here when a new gate is added; rule "grammar-note" rejects any other id in a note.
 */
export const GRAMMAR_STRUCTURES: Readonly<Record<string, { day: number; what: string }>> = {
  has: { day: 29, what: 'has: the third-person form of "have"' },
  "third-person-s": { day: THIRD_PERSON_S_DAY, what: "the Present Simple -s of he / she / it (likes, lives, works)" },
  "es-ending": { day: THIRD_PERSON_S_DAY, what: "the Present Simple -es / -ies of he / she / it (goes, watches, studies)" },
  "do-does-question": { day: THIRD_PERSON_S_DAY, what: 'Present Simple questions with does ("What does she do?")' },
  "do-not": { day: THIRD_PERSON_S_DAY, what: 'negative do-support ("do not" / "don\'t")' },
  but: { day: BUT_DAY, what: 'the linking word "but" for a contrast (I like tea, but I do not like coffee)' },
  "make-do": { day: MAKE_DO_DAY, what: "make and do with their nouns (make a mistake, make the bed, do homework, do the dishes)" },
  "both-either-neither": { day: BOTH_EITHER_DAY, what: "both ... and, either ... or, neither ... nor (Both Leo and Ann like chess. Neither Dan nor Rose is tired)" },
  "as-as": { day: AS_AS_DAY, what: "as + adjective / adverb + as and not as ... as (Leo is as tall as Ann. The train is not as fast as the plane)" },
  "passive-past": { day: PASSIVE_PAST_DAY, what: "the past passive: was / were + past participle, by + the doer (The bridge was built two centuries ago. The clock was invented by a man)" },
  "relative-who-which-that": { day: RELATIVE_DAY, what: "relative clauses with who (people), which (things) and that (both) as the subject of the clause (the man who lives here, the bus that goes to the market)" },
  "relative-where-whose": { day: RELATIVE_WHERE_WHOSE_DAY, what: "relative clauses with where for a place (the town where Ray was born) and whose for the owner (the woman whose bag is red)" },
  "phrasal-verbs-1": { day: PHRASAL_VERBS_1_DAY, what: "phrasal verbs: a verb + a small word that together have one meaning (look for, turn on / off, pick up, give up)" },
  "there-was-will-be": { day: THERE_WAS_DAY, what: "there was / there were / there will be, their negatives and questions (There was a small fire. Were there many people? There will be a market on Sunday)" },
  reflexives: { day: REFLEXIVES_DAY, what: "reflexive pronouns myself ... themselves and by myself (= alone, without help): I made it myself. Leo cooked by himself" },
  "past-perfect": { day: PAST_PERFECT_DAY, what: "the past perfect: had + past participle for the earlier of two past events, with before / after / by the time and already (The bus had left before we arrived)" },
  "present-perfect-continuous": { day: PP_CONTINUOUS_DAY, what: "the present perfect continuous: have / has been + verb-ing for an activity that started in the past and is still going on (I have been learning English for a year. How long have you been waiting?)" },
  "perfect-passive": { day: PERFECT_PASSIVE_DAY, what: "the perfect passive: has / have been + past participle for news that is new now (A new library has been opened. The roads have been repaired)" },
  "reported-statements": { day: REPORTED_STATEMENTS_DAY, what: "reported statements: said (that) / told + person (that) + a clause, the tense moves back (He said that he was tired. She told me she would call)" },
  "reported-time-place": { day: REPORTED_TIME_PLACE_DAY, what: "the time and place words of a report told later (today -> that day, tomorrow -> the next day, yesterday -> the day before, here -> there)" },
  "reported-questions": { day: REPORTED_QUESTIONS_DAY, what: "reported and indirect questions: asked if / whether, asked where / what + the statement word order (She asked where the station was. Do you know where the bank is?)" },
  "reported-commands": { day: REPORTED_COMMANDS_DAY, what: "reported commands and requests: told / asked + person + to / not to + verb (The doctor told me to rest. She asked me not to run)" },
  "although-however": { day: ALTHOUGH_HOWEVER_DAY, what: "although + a clause (never with but in the same sentence) and However, at the start of a new sentence (Although it was late, we went out. It was late. However, we went out)" },
  despite: { day: DESPITE_DAY, what: "despite / in spite of + a noun or verb-ing, never a clause (Despite the rain, we went out. In spite of being tired, Leo helped); although takes the clause" },
  "it-adj-to": { day: IT_ADJ_TO_DAY, what: "It is + adjective (+ for + someone) + to + verb (It is important to save water. It is easy for me to sort rubbish)" },
  "third-conditional": { day: THIRD_CONDITIONAL_DAY, what: "the third conditional: if + had + past participle, would (not) have + past participle for a past that did not happen (If Nan had taken her phone, she would have caught the flight)" },
  "third-conditional-regret": { day: THIRD_CONDITIONAL_REGRET_DAY, what: "the third conditional about your own mistakes, in speech: would've / wouldn't have, I'd have, If I'd known (If I'd checked the time, I wouldn't have missed the train)" },
  "should-have": { day: SHOULD_HAVE_DAY, what: "should / shouldn't have + past participle for a regret or a criticism about the past (I should have gone to bed earlier. You shouldn't have eaten so much)" },
  wish: { day: WISH_DAY, what: "I wish + the past for a wish about now (I wish I had more time. I wish I could swim), and I wish I had + past participle for a regret about the past" },
  "perfect-modals-deduction": { day: PERFECT_MODALS_DAY, what: "must / might / can't have + past participle for a guess about the past (He must have been tired. She might have missed the bus. It can't have been Leo)" },
  "have-something-done": { day: HAVE_SOMETHING_DONE_DAY, what: "have / get something done: have / get + a thing + past participle when another person does the work for you (I had my hair cut. I'm getting my phone repaired)" },
  "be-used-to": { day: BE_USED_TO_DAY, what: "be / get used to + a noun or verb-ing for something that feels normal now (I am used to the heat. She is getting used to driving on the left); used to + a base verb is a past habit" },
  "suggestions-shall": { day: SUGGESTIONS_DAY, what: "offers and suggestions: Shall I / we ...?, Let's ..., Why don't we ...?, How about + verb-ing? (Shall we start? Let's have a break. How about meeting on Friday?)" },
  "opinion-paragraph": { day: OPINION_PARAGRAPH_DAY, what: "the plan of an opinion paragraph: In my opinion, ... First, ... Also, ... For example, ... However, ... In conclusion, ... (a card id only, no gate)" },
  "question-tags": { day: QUESTION_TAGS_DAY, what: "question tags: the auxiliary of the statement with the other polarity and the subject's pronoun (It's cold, isn't it? You work here, don't you? You weren't there, were you?)" },
  "non-defining-relative": { day: NON_DEFINING_DAY, what: "a non-defining relative clause: a comma + who / which / where after a name or a known thing, never that (Songkran, which is in April, is a water festival)" },
  "purpose": { day: PURPOSE_DAY, what: "purpose: to / in order to + verb and so that + a clause (I use an app to learn English. I saved money so that I could buy a bike)" },
  "past-perfect-story": { day: PAST_PERFECT_STORY_DAY, what: "the past perfect against the past simple in a story with when (When we arrived, the bus had left = it left before we arrived; When we arrived, the bus left = after)" },
  "modals-deduction": { day: MODALS_DEDUCTION_DAY, what: "might / may for possibility and must be / can't be for a deduction about now (It might rain. He must be tired. It can't be the cat)" },
  "phrasal-verbs-2": { day: PHRASAL_VERBS_2_DAY, what: "phrasal verbs with an object: a noun before or after the small word (put on your coat / put your coat on), a pronoun always before it (put it on)" },
  "defining-relative": { day: OBJECT_RELATIVE_DAY, what: "defining relative clauses: the person who ..., the thing that / which ..., and the object relative (the cake that Rose made, the man who we met)" },
  "passive-question": { day: PASSIVE_QUESTION_DAY, what: "passive questions: is / are / was / were + subject + past participle (Is it made of wood? When was the bridge built?)" },
  "passive-present": { day: PASSIVE_PRESENT_DAY, what: "the present passive: is / are + past participle, by + the doer (Rice is grown in Thailand. The bags are made by hand)" },
  "second-conditional": { day: SECOND_CONDITIONAL_DAY, what: "the second conditional: if + past, would + verb for an unreal or unlikely present or future (If I had a million baht, I would buy a house)" },
  "if-i-were": { day: IF_I_WERE_DAY, what: 'were with I / he / she / it in an unreal condition, and the advice phrase "If I were you, I would ..."' },
  "could-able": { day: COULD_ABLE_DAY, what: "could / couldn't for a general past ability and was / were able to for managing on one occasion (I could swim when I was six. I was able to open the door)" },
  "ed-ing-adjectives": { day: ED_ING_DAY, what: "-ed adjectives for how a person feels and -ing adjectives for what causes the feeling (I am bored. The film is boring)" },
  "clock-time": { day: CLOCK_TIME_DAY, what: "telling the time (What time is it? It is seven o'clock / half past seven)" },
  "time-prepositions": { day: TIME_PREPOSITION_DAY, what: "at / on / in with times, days and months (at seven o'clock, on Monday, in May)" },
  "present-continuous": { day: PRESENT_CONTINUOUS_DAY, what: "the present continuous statement (am / is / are + verb-ing: She is reading)" },
  "continuous-question": { day: CONTINUOUS_QUESTION_DAY, what: "present continuous questions, short answers and negatives (What are you doing? Is he reading? No, he isn't)" },
  "past-be": { day: PAST_BE_DAY, what: "the Past Simple of be (was / were, wasn't / weren't)" },
  "past-regular": { day: PAST_REGULAR_DAY, what: "the regular Past Simple (-ed: walked, played, studied, stopped, visited)" },
  "past-did": { day: PAST_DID_DAY, what: 'Past Simple questions and negatives with did / didn\'t ("Did you walk?", "I didn\'t walk")' },
  "past-irregular": { day: PAST_IRREGULAR_DAY, what: "irregular Past Simple forms (went, had, saw, bought ...); taught from week 12" },
  "can-ability": { day: CAN_ABILITY_DAY, what: "can / can't + base verb for ability (I can swim. Can you swim? Yes, I can. No, I can't)" },
  "can-request": { day: CAN_REQUEST_DAY, what: 'can / could for requests and permission (Can I have the menu? Can you help me, please? Could you ..., please?)' },
  comparative: { day: COMPARATIVE_DAY, what: "the comparative with -er and than (bigger than, easier, nicer)" },
  "comparative-more": { day: COMPARATIVE_MORE_DAY, what: "the comparative with more + a long adjective, and better / worse (more expensive than, better than)" },
  "going-to": { day: GOING_TO_DAY, what: "going to + a base verb for plans and what you see coming (I am going to swim. It is going to rain)" },
  "going-to-question": { day: GOING_TO_QUESTION_DAY, what: "going to in questions, negatives and short answers (Are you going to swim? I am not going to swim)" },
  "infinitive-want": { day: INFINITIVE_WANT_DAY, what: "want / need / like to + a base verb (I want to swim. She needs to work)" },
  superlative: { day: SUPERLATIVE_DAY, what: "the superlative (the biggest, the most expensive, the best)" },
  will: { day: WILL_DAY, what: "will / won't for predictions, promises and decisions made now (I will help. It will rain. Will you come? Yes, I will)" },
  should: { day: SHOULD_DAY, what: "should / shouldn't + a base verb for advice (You should sleep. You shouldn't run. Should I go?)" },
  must: { day: MUST_DAY, what: "must / mustn't + a base verb for rules and strong duty (You must stop. You mustn't run)" },
  "have-to": { day: HAVE_TO_DAY, what: "have to / has to / don't have to + a base verb (I have to work. She has to cook. You don't have to come)" },
  "have-to-past-future": { day: HAVE_TO_PAST_FUTURE_DAY, what: "had to and will have to + a base verb (I had to go. We will have to wait)" },
  "there-is-are": { day: THERE_DAY, what: "there is / there are for what exists (There is a park. There are two chairs. Is there a park? Yes, there is)" },
  "some-any": { day: SOME_ANY_DAY, what: "some in statements, any in negatives and questions (There is some milk. There isn't any milk. Is there any milk?)" },
  "much-many": { day: MUCH_MANY_DAY, what: "many + plural nouns, much + uncountable nouns, a lot of, How much / How many + a noun (many eggs, much water, a lot of rice)" },
  "would-like": { day: WOULD_LIKE_DAY, what: "would like for polite wishes and offers (I would like tea. I'd like to swim. Would you like some tea? Yes, please / No, thanks)" },
  "question-words": { day: QUESTION_WORDS_DAY, what: "question word order: Where do you live? What are you doing? Who lives here? (a question word + do / does / be + the subject; no auxiliary in a subject question)" },
  "which-whose": { day: WHICH_WHOSE_DAY, what: "which for a choice and whose for the owner (Which bag do you like? Whose bag is this? It is mine)" },
  "how-questions": { day: HOW_QUESTIONS_DAY, what: "How often / long / far / old / tall ...? and the answers (once a week, one hour, two kilometres)" },
  "prepositions-place": { day: PREP_PLACE_DAY, what: "next to, in front of, across (from), over for where something is (The cafe is next to the bank. The bridge is over the river)" },
  directions: { day: DIRECTIONS_DAY, what: "directions: go straight, go along / through / across / over / into / down, turn left at the corner (Go along the street. Go through the park)" },
  "present-perfect": { day: PRESENT_PERFECT_DAY, what: "the present perfect: have / has + past participle (I have visited Mali. She has never been to Japan)" },
  "past-participle": { day: 152, what: "irregular past participles that differ from the past form (seen, done, eaten, taken, written ...)" },
  "present-perfect-question": { day: PP_QUESTION_DAY, what: "present perfect questions and short answers (Have you ever visited Mali? Yes, I have. No, I haven't)" },
  "just-already-yet": { day: JUST_ALREADY_YET_DAY, what: "just, already and yet with the present perfect (I have just arrived. She has already eaten. I have not eaten yet)" },
  "been-gone": { day: BEEN_GONE_DAY, what: "has been to (visited and came back) and has gone to (is there now); the participle gone" },
  "for-since": { day: FOR_SINCE_DAY, what: "for + a length of time and since + a starting point with the present perfect (I have lived here for ten years / since 2019)" },
  "pp-vs-past-1": { day: PP_VS_PAST_DAY, what: "present perfect for a time that is not finished (today, this week, so far) against the past simple for a finished time (yesterday, in 2019)" },
  "pp-vs-past-2": { day: 169, what: "telling a life story: the past simple for finished events and the present perfect for what is still true (Mali was born in Chiang Mai. She has painted for thirty years)" },
  "past-continuous": { day: PAST_CONTINUOUS_DAY, what: "the past continuous (was / were + verb-ing: I was cooking when the phone rang)" },
  "used-to": { day: USED_TO_DAY, what: "used to + a base verb for a past habit that is over (I used to play football)" },
  "gerund-infinitive": { day: GERUND_DAY, what: "verb + -ing or + to by pattern (enjoy swimming, finish cooking; want to swim, decide to go)" },
  "few-little": { day: FEW_LITTLE_DAY, what: "a few + plural noun and a little + uncountable noun (a few friends, a little water)" },
  "zero-conditional": { day: ZERO_CONDITIONAL_DAY, what: "the zero conditional: if / when + present, present for facts, habits and rules (If you heat ice, it melts)" },
  "time-clauses": { day: TIME_CLAUSES_DAY, what: "time clauses: when / before / after + the present for the future (I will call you when I arrive; before I eat)" },
  "first-conditional": { day: FIRST_CONDITIONAL_DAY, what: "the first conditional: if / unless + present, will (If it rains, I will stay home. We will go unless it rains)" },
  "present-continuous-future": { day: PC_FUTURE_DAY, what: "the present continuous for a fixed future arrangement (I am meeting Ann on Friday)" },
  "so-because": { day: SO_BECAUSE_DAY, what: "so for a result and because + clause / because of + noun (I was tired, so I slept)" },
  "too-enough": { day: TOO_ENOUGH_DAY, what: "too + adjective (too big) and adjective + enough (big enough)" },
  "adverbs-manner": { day: ADVERB_MANNER_DAY, what: "adverbs of manner (carefully, quickly, easily) and their comparison (more quickly)" },
  "frequency-adverb": { day: FREQUENCY_ADVERB_DAY, what: "adverbs of frequency (always, usually, often, sometimes, never) and their place before the main verb / after be" },
};

export type GrammarGate = {
  /** The structure (a key of GRAMMAR_STRUCTURES) this form belongs to. */
  structure: string;
  /** First lesson day on which the form may be used. */
  day: number;
  /** What the form is, for the message. */
  what: string;
  /** How the author can rewrite the sentence (correct English only). */
  fix: string;
  /** "warning" when the day is not from the curriculum (a decision still to be taken). */
  severity?: "warning";
  /** Only a form right after am / is / are (also after "not"): "is raining", not "I like swimming" or "the morning". */
  afterBe?: true;
  /** For the synthetic keys "more + adjective" / "most + adjective": the bank adjectives that take them. */
  adjectives?: ReadonlySet<string>;
  /** For the synthetic keys of going to / want to: the base verbs that follow "to" (not a place). */
  verbs?: ReadonlySet<string>;
  /** For the relative-clause keys: the noun forms of the bank (singular and plural). */
  nouns?: ReadonlySet<string>;
  /** For a phrasal-verb key: the bank entry (head forms and particle). */
  phrasal?: PhrasalEntry;
};

const QW_BEFORE_HAVE = new Set(["what", "where", "when", "why", "how", "who", "which", "and", "but"]);
const BE_FORMS: ReadonlySet<string> = new Set(["am", "is", "are"]);
const CONTINUOUS_FIX = `Rewrite the sentence with the Present Simple or with be + adjective (for example "It is rainy"), or explain the form in the \`glossary\` of a read_passage.`;

const THIRD_PERSON_FIX = `Rewrite the sentence with I / you / we / they and the base verb (for example "They live in Bangkok"), or explain the form in the \`glossary\` of a read_passage.`;

export const GRAMMAR_NOT_BEFORE: Readonly<Record<string, GrammarGate>> = {
  has: { structure: "has", day: 29, what: 'the third-person form of "have" ("has")', fix: `Use "have" with I / you / we / they (for example "I have a sister"), or explain "has" in the \`glossary\` of a read_passage.` },
  does: { structure: "do-does-question", day: THIRD_PERSON_S_DAY, what: 'the Present Simple form "does"', fix: `Use "do" with I / you / we / they (for example "How do you spell it?"), or explain "does" in the \`glossary\` of a read_passage.` },
  goes: { structure: "es-ending", day: THIRD_PERSON_S_DAY, what: 'the third-person -s form of "go"', fix: THIRD_PERSON_FIX },
  "do not": {
    structure: "do-not", day: THIRD_PERSON_S_DAY, what: 'negative do-support ("do not" / "don\'t"): Present Simple negatives (questions such as "Do you ...?" are allowed earlier)',
    fix: `Use "am not" / "is not" / "are not" (for example "I am not a doctor"), or explain the form in the \`glossary\` of a read_passage.`,
  },
  "o'clock": {
    structure: "clock-time", day: CLOCK_TIME_DAY, what: 'telling the time with "o\'clock"',
    fix: `Rewrite the sentence without clock times, or explain "o'clock" in the \`glossary\` of a read_passage.`,
  },
  can: { structure: "can-ability", day: CAN_ABILITY_DAY, what: 'the modal "can" / "can\'t" (ability)', fix: `Rewrite the sentence without "can" (for example "I swim" or "I am able" is not A1: use "I swim every day"), or explain "can" in the \`glossary\` of a read_passage.` },
  will: { structure: "will", day: WILL_DAY, what: 'the modal "will" / "won\'t" / \'ll (predictions, promises, decisions)', fix: `Rewrite the sentence in the present or with "going to" (taught), or explain "will" in the \`glossary\` of a read_passage.` },
  should: { structure: "should", day: SHOULD_DAY, what: 'the modal "should" / "shouldn\'t" (advice)', fix: `Rewrite the sentence as a plain statement ("Sleep early" or "It is good to sleep early" is not A1: use "I sleep early"), or explain "should" in the \`glossary\` of a read_passage.` },
  must: { structure: "must", day: MUST_DAY, what: 'the modal "must" / "mustn\'t" (rules, strong duty)', fix: `Rewrite the sentence without "must" (for example "We stop here"), or explain "must" in the \`glossary\` of a read_passage.` },
  there: { structure: "there-is-are", day: THERE_DAY, what: '"there is" / "there are" / "there\'s" (what exists)', fix: `Rewrite the sentence with "have" or a place ("I have a park near my house", "The park is near my house"), or explain "there is" in the \`glossary\` of a read_passage.` },
  any: { structure: "some-any", day: SOME_ANY_DAY, what: 'the word "any" (negatives and questions)', fix: `Rewrite the sentence with "no" or a name of the thing ("I have no milk"), or explain "any" in the \`glossary\` of a read_passage.` },
  would: { structure: "would-like", day: WOULD_LIKE_DAY, what: 'the modal "would" / "wouldn\'t" (would like)', fix: `Rewrite the sentence with "want" ("I want tea") or "Do you want ...?", or explain "would like" in the \`glossary\` of a read_passage.` },
  which: { structure: "which-whose", day: WHICH_WHOSE_DAY, what: 'the question word "which" (a choice)', fix: `Rewrite the question with "what" ("What bag do you like?" is not natural: ask "Do you like the red bag?"), or explain "which" in the \`glossary\` of a read_passage.` },
  whose: { structure: "which-whose", day: WHICH_WHOSE_DAY, what: 'the question word "whose" (the owner)', fix: `Rewrite the question with "who" ("Who has the bag?"), or explain "whose" in the \`glossary\` of a read_passage.` },
  ...Object.fromEntries([["front", "in front of"], ["across", "across (from)"], ["over", "over"]].map(([w, what]) => [w, {
    structure: "prepositions-place", day: PREP_PLACE_DAY, what: `the place preposition "${what}"`,
    fix: `Use a taught place word (near, behind, between, opposite, in, on, under), or explain "${what}" in the \`glossary\` of a read_passage.`,
  } satisfies GrammarGate])),
  ...Object.fromEntries(["along", "through", "into", "down", "straight"].map((w) => [w, {
    structure: "directions", day: DIRECTIONS_DAY, what: `the direction word "${w}" (go ${w} ...)`,
    fix: `Use "turn left / right at the ..." (taught), or explain "${w}" in the \`glossary\` of a read_passage.`,
  } satisfies GrammarGate])),
  ...Object.fromEntries(Object.entries(PARTICIPLE_DAYS).map(([w, day]) => [w, {
    structure: w === "been" ? "present-perfect" : w === "gone" ? "been-gone" : "past-participle", day, what: `the participle "${w}" (first taught on day ${day})`,
    fix: `Rewrite the sentence in the past simple or the present, or explain "${w}" in the \`glossary\` of a read_passage.`,
  } satisfies GrammarGate])),
  ...Object.fromEntries(["just", "already", "yet"].map((w) => [w, {
    structure: "just-already-yet", day: JUST_ALREADY_YET_DAY, what: `the word "${w}" (present perfect)`,
    fix: `Rewrite the sentence without "${w}", or explain it in the \`glossary\` of a read_passage.`,
  } satisfies GrammarGate])),
  ...Object.fromEntries(["both", "either", "neither", "nor"].map((w) => [w, {
    structure: "both-either-neither", day: BOTH_EITHER_DAY, what: `the word "${w}" (both ... and, either ... or, neither ... nor)`,
    fix: `Use "and" / "or" / two sentences ("Leo likes chess. Ann likes chess, too"), or explain "${w}" in the \`glossary\` of a read_passage.`,
  } satisfies GrammarGate])),
  ...Object.fromEntries(["despite", "spite"].map((w) => [w, {
    structure: "despite", day: DESPITE_DAY, what: `the word "${w}" (despite / in spite of + a noun)`,
    fix: `Use although + a clause (taught: "Although it rained, we went out"), or explain "${w}" in the \`glossary\` of a read_passage.`,
  } satisfies GrammarGate])),
  ...Object.fromEntries(["although", "however"].map((w) => [w, {
    structure: "although-however", day: ALTHOUGH_HOWEVER_DAY, what: `the linking word "${w}" (a contrast)`,
    fix: `Use ", but" (taught: "It was late, but we went out"), or explain "${w}" in the \`glossary\` of a read_passage.`,
  } satisfies GrammarGate])),
  shall: { structure: "suggestions-shall", day: SUGGESTIONS_DAY, what: 'the modal "shall" (Shall I ...? Shall we ...? offers and suggestions)', fix: `Use "Do you want me to ...?" or "Can I ...?" ("Can I help you?"), or explain "shall" in the \`glossary\` of a read_passage.` },
  could: { structure: "can-request", day: CAN_REQUEST_DAY, what: 'the polite request "Could you ...?" / "Could I ...?"', fix: `Rewrite the sentence without "could" (use "please": "Help me, please"), or explain "could" in the \`glossary\` of a read_passage.` },
  "can (request)": { structure: "can-request", day: CAN_REQUEST_DAY, what: 'a request or permission with can ("Can I have ...?", "Can we ...?", "Can you ..., please?")', fix: `Rewrite the sentence as a statement ("I want the menu, please") or explain the request in the \`glossary\` of a read_passage.` },
  than: { structure: "comparative", day: COMPARATIVE_DAY, what: 'the word "than" of the comparative', fix: `Rewrite the sentence without a comparison (for example "This bag is big"), or explain "than" in the \`glossary\` of a read_passage.` },
  "better than": { structure: "comparative-more", day: COMPARATIVE_MORE_DAY, what: '"better than" (the comparative of good)', fix: `Rewrite the sentence without "better than", or explain it in the \`glossary\` of a read_passage.` },
  was: { structure: "past-be", day: PAST_BE_DAY, what: 'the Past Simple of be ("was")', fix: `Use "am" / "is" / "are" (the present), or explain "was" in the \`glossary\` of a read_passage.` },
  were: { structure: "past-be", day: PAST_BE_DAY, what: 'the Past Simple of be ("were")', fix: `Use "am" / "is" / "are" (the present), or explain "were" in the \`glossary\` of a read_passage.` },
  did: { structure: "past-did", day: PAST_DID_DAY, what: 'the Past Simple helper "did" (Did you ...? / didn\'t)', fix: `Use "do" / "does" (the present), or explain "did" in the \`glossary\` of a read_passage.` },
  ...Object.fromEntries(SAME_FORM_PAST.map((w) => [`${w} (past)`, {
    structure: "past-irregular", day: SAME_FORM_PAST_DAY, what: `the past "${w}" (spelled like the present: "Yesterday I ${w}...")`,
    fix: `Rewrite the sentence in the present, or explain "${w}" in the \`glossary\` of a read_passage.`,
  } satisfies GrammarGate])),
  ...Object.fromEntries(Object.entries(IRREGULAR_PAST_DAYS).map(([w, day]) => [w, {
    structure: "past-irregular", day, what: `the irregular Past Simple form "${w}" (first taught on day ${day})`,
    fix: `Rewrite the sentence in the present, or with a regular verb in the past ("walked", "played"), or explain "${w}" in the \`glossary\` of a read_passage.`,
  } satisfies GrammarGate])),
  ...Object.fromEntries(["raining", "snowing"].map((w) => [w, {
    structure: "present-continuous", day: PRESENT_CONTINUOUS_DAY, afterBe: true, what: `the present continuous "be ${w}"`, fix: CONTINUOUS_FIX,
  } satisfies GrammarGate])),
  ...Object.fromEntries(["always", "usually", "often", "sometimes", "never"].map((w) => [w, {
    structure: "frequency-adverb", day: FREQUENCY_ADVERB_DAY, what: `the frequency adverb "${w}" and its word order (before the main verb, after "be")`,
    fix: `Rewrite the sentence without "${w}" (for example "I eat rice."), or explain the word in the \`glossary\` of a read_passage.`,
  } satisfies GrammarGate])),
};

/** Words that look like a third-person -s form but are words in their own right (interjections); never generated. */
const NOT_A_VERB_FORM: ReadonlySet<string> = new Set(["thanks"]);

/** "live" -> "lives", "watch" -> "watches", "study" -> "studies", "go" -> "goes". */
export function thirdPersonS(word: string): string {
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh|o)$/.test(word)) return `${word}es`;
  return `${word}s`;
}

/** form -> gate, plus the base word for a generated form. */
function gates(ctx: RuleContext): Map<string, GrammarGate & { base?: string }> {
  const out = new Map<string, GrammarGate & { base?: string }>(Object.entries(GRAMMAR_NOT_BEFORE));
  const nouns = new Set<string>();
  const bankWords = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    bankWords.add(item.word.toLowerCase());
    if (item.pos === "noun") nouns.add(item.word.toLowerCase());
  }
  for (const { item } of ctx.bank.values()) {
    const base = item.word.toLowerCase().split(/\s+/)[0];
    if (item.pos !== "verb" || ["be", "have", "do"].includes(base) || nouns.has(base)) continue;
    const form = thirdPersonS(base);
    if (NOT_A_VERB_FORM.has(form) || ALWAYS_ALLOWED.has(form) || bankWords.has(form)) continue; // a word in its own right
    if (!out.has(form)) out.set(form, { structure: /(s|x|z|ch|sh|o)$|[^aeiou]y$/.test(base) ? "es-ending" : "third-person-s", day: THIRD_PERSON_S_DAY, base, what: `the third-person -s form of "${base}"`, fix: THIRD_PERSON_FIX });
  }
  // the present continuous: the -ing form of every verb entry, only right after am / is / are
  for (const { item } of ctx.bank.values()) {
    const base = item.word.toLowerCase().split(/\s+/)[0];
    if (item.pos !== "verb" || base === "be") continue;
    for (const form of surfaceForms(item)) {
      if (!form.endsWith("ing") || form === base || bankWords.has(form) || ALWAYS_ALLOWED.has(form) || out.has(form)) continue;
      out.set(form, { structure: "present-continuous", day: PRESENT_CONTINUOUS_DAY, afterBe: true, base, what: `the present continuous "be ${form}"`, fix: CONTINUOUS_FIX });
    }
  }
  // the regular Past Simple: the -ed form of every verb entry (listed forms and generated ones), unless the form is a word in its own right (tired)
  for (const { item } of ctx.bank.values()) {
    const base = item.word.toLowerCase().split(/\s+/)[0];
    if (item.pos !== "verb" || ["be", "have", "do"].includes(base)) continue;
    const forms = [...surfaceForms(item), ...Object.values(item.forms ?? {}).flatMap((v) => v.toLowerCase().split("/").map((x) => x.trim().split(/\s+/)[0]))];
    for (const form of forms) {
      if (!/^[a-z]{3,}ed$/.test(form) || form === base || bankWords.has(form) || ALWAYS_ALLOWED.has(form) || out.has(form)) continue;
      out.set(form, { structure: "past-regular", day: PAST_REGULAR_DAY, base, what: `the regular Past Simple form "${form}" of "${base}"`, fix: `Rewrite the sentence in the present ("I ${base}"), or explain "${form}" in the \`glossary\` of a read_passage.` });
    }
  }
  // comparatives and superlatives: the listed forms of every adjective of the bank
  const moreAdj = new Set<string>(), mostAdj = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "adjective") continue;
    const adj = item.word.toLowerCase();
    const comp = (item.forms?.comparative ?? "").toLowerCase(), sup = (item.forms?.superlative ?? "").toLowerCase();
    if (/^more\s/.test(comp)) moreAdj.add(adj);
    else if (comp && !bankWords.has(comp) && !ALWAYS_ALLOWED.has(comp) && !out.has(comp)) out.set(comp, { structure: comp.endsWith("er") ? "comparative" : "comparative-more", day: comp.endsWith("er") ? COMPARATIVE_DAY : COMPARATIVE_MORE_DAY, what: `the comparative "${comp}" of "${adj}"`, fix: `Rewrite the sentence without a comparison, or explain "${comp}" in the \`glossary\` of a read_passage.` });
    if (/^most\s/.test(sup)) mostAdj.add(adj);
    else if (sup && !bankWords.has(sup) && !ALWAYS_ALLOWED.has(sup) && !out.has(sup)) out.set(sup, { structure: "superlative", day: SUPERLATIVE_DAY, what: `the superlative "${sup}" of "${adj}" (superlatives come on day ${SUPERLATIVE_DAY})`, fix: `Rewrite the sentence without a superlative, or explain "${sup}" in the \`glossary\` of a read_passage.` });
  }
  // going to + verb and want / need / like to + verb: the verbs are the bank's base verbs (a place after "to" is the present continuous of go and stays free)
  const verbBases = new Set<string>(["be", "have", "do", "rain", "snow"]);
  for (const { item } of ctx.bank.values()) if (item.pos === "verb" || item.pos === "auxiliary verb") verbBases.add(item.word.toLowerCase().split(/\s+/)[0]);
  verbBases.delete("work"); // "going to work" is the place (the workplace): the one ambiguous word, a false negative on purpose
  out.set("going to + verb", { structure: "going-to", day: GOING_TO_DAY, verbs: verbBases, what: '"going to" + a base verb (plans and predictions)', fix: `Rewrite the sentence in the present ("I swim") or with the present continuous of go and a place ("I am going to the market"), or explain "going to" in the \`glossary\` of a read_passage.` });
  out.set("going to (question or negative)", { structure: "going-to-question", day: GOING_TO_QUESTION_DAY, what: '"going to" in a question or a negative', fix: `Use a statement with "going to" ("I am going to swim"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("want to + verb", { structure: "infinitive-want", day: INFINITIVE_WANT_DAY, verbs: verbBases, what: '"want / need / like to" + a base verb', fix: `Use a noun ("I want rice", "I like football") or "like swimming", or explain the form in the \`glossary\` of a read_passage.` });
  out.set("have to + verb", { structure: "have-to", day: HAVE_TO_DAY, verbs: verbBases, what: '"have / has / had to" + a base verb (duty)', fix: `Rewrite the sentence with a plain verb ("I work") or with "need to" ("I need to work", taught), or explain "have to" in the \`glossary\` of a read_passage.` });
  out.set("had to / will have to + verb", { structure: "have-to-past-future", day: HAVE_TO_PAST_FUTURE_DAY, verbs: verbBases, what: '"had to" and "will have to" + a base verb (taught on day 130)', fix: `Rewrite the sentence with the present "have to" ("I have to go") or "must", or explain the form in the \`glossary\` of a read_passage.` });
  const nounWords = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "noun") continue;
    const w = item.word.toLowerCase();
    nounWords.add(w);
    for (const pl of [item.forms?.plural, `${w}s`, `${w}es`, /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : undefined]) if (pl) nounWords.add(pl.toLowerCase());
  }
  // relative clauses (239 subject, 240 object): noun forms of the bank, and every verb form (base, -s, past, -ing) to tell "that book" from "that goes"
  const verbForms = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb" && item.pos !== "auxiliary verb") continue;
    for (const f of surfaceForms(item)) verbForms.add(f);
    for (const v of Object.values(item.forms ?? {})) for (const x of v.toLowerCase().split("/")) verbForms.add(x.trim().split(/\s+/)[0]);
    verbForms.add(thirdPersonS(item.word.toLowerCase().split(/\s+/)[0]));
  }
  out.set("who / which / that + verb (relative clause)", { structure: "relative-who-which-that", day: RELATIVE_DAY, nouns: nounWords, verbs: verbForms, what: 'a relative clause (a noun + who / which / that + verb: the man who lives here)', fix: `Use two sentences ("The man lives here. He is a doctor"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("who / which / that + subject + verb (object relative)", { structure: "defining-relative", day: OBJECT_RELATIVE_DAY, nouns: nounWords, verbs: verbForms, what: 'an object relative clause (a noun + who / which / that + subject + verb: the cake that Rose made)', fix: `Use two sentences ("Rose made a cake. It is delicious") or a subject relative, or explain the form in the \`glossary\` of a read_passage.` });
  out.set("where / whose (relative clause)", { structure: "relative-where-whose", day: RELATIVE_WHERE_WHOSE_DAY, nouns: nounWords, verbs: verbForms, what: 'a relative clause with where / whose (the place where we met, the woman whose bag is red)', fix: `Use two sentences ("We met at a cafe. It is near the bank"; "The woman has a red bag. She is Ann") or who / which / that, or explain the form in the \`glossary\` of a read_passage.` });
  // phrasal verbs (253, 254): every two-word verb entry with a particle, gated until the day the entry is taught; the older chunks (wake up, get up) are free
  for (const entry of phrasalEntries([...ctx.bank.values()].map(({ item }) => item))) {
    const day = ctx.taughtIn.get(entry.id)?.day;
    if (day !== undefined && day < PHRASAL_VERBS_1_DAY) continue;
    out.set(`phrasal verb "${entry.word}"`, {
      structure: day === undefined || day > PHRASAL_VERBS_1_DAY ? "phrasal-verbs-2" : "phrasal-verbs-1", day: day ?? 366, phrasal: entry, // an entry no lesson teaches yet: never allowed
      what: `the phrasal verb "${entry.word}"${day === undefined ? " (its entry is not taught in any lesson yet)" : ` (its entry is taught on day ${day})`}`,
      fix: `Use a one-word verb (find, open, close, take, stop, wear ...) or teach the phrasal verb first, or explain it in the \`glossary\` of a read_passage.`,
    });
  }
  // deduction (260): sentence-level keys, see usedForms
  out.set("might / may (possibility)", { structure: "modals-deduction", day: MODALS_DEDUCTION_DAY, what: '"might" / "may" for possibility (It might rain. He may be at home)', fix: `Use "maybe" + a sentence ("Maybe it will rain") or "probably" (taught), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("must be / can't be (deduction)", { structure: "modals-deduction", day: MODALS_DEDUCTION_DAY, what: '"must be" / "can\'t be" for a deduction about now (He must be tired. It can\'t be the cat)', fix: `Use "I think" / "I am sure" + a sentence ("I am sure he is tired"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("much + noun", { structure: "much-many", day: MUCH_MANY_DAY, verbs: nounWords, what: '"much" before a noun and "How much" + a noun (many, How many + a noun and "How much is it?" are older: "many" has been vocabulary since day 19)', fix: `Rewrite the sentence with a number ("two eggs") or "some", or explain "much" in the \`glossary\` of a read_passage.` });
  // too / enough (164): "too" before an adjective, adverb, much or many (not "me too"), and an adjective before "enough"
  const adjWords = new Set<string>(["late", "early", "soon", "fast", "well"]); // "too much / too many" are older (day 113, health advice) and stay free
  for (const { item } of ctx.bank.values()) if (item.pos === "adjective") adjWords.add(item.word.toLowerCase());
  out.set("too + adjective", { structure: "too-enough", day: TOO_ENOUGH_DAY, adjectives: adjWords, what: '"too" before an adjective (too big, too expensive); "too much / too many" are older and free', fix: `Rewrite the sentence with "very" ("It is very big"), or explain "too" in the \`glossary\` of a read_passage.` });
  out.set("adjective + enough", { structure: "too-enough", day: TOO_ENOUGH_DAY, adjectives: adjWords, what: '"enough" after an adjective (big enough)', fix: `Rewrite the sentence without "enough" ("It is big"), or explain it in the \`glossary\` of a read_passage.` });
  // manner adverbs (170): the listed forms.adverb of every adjective entry that is not a word of its own (carefully, quickly; not fast, hard, well)
  for (const { item } of ctx.bank.values()) {
    const adv = item.forms?.adverb?.toLowerCase();
    if (item.pos !== "adjective" || !adv || bankWords.has(adv) || ALWAYS_ALLOWED.has(adv) || adv === item.word.toLowerCase() || out.has(adv) || LEXICAL_ADVERBS.has(adv)) continue;
    out.set(adv, { structure: "adverbs-manner", day: ADVERB_MANNER_DAY, what: `the manner adverb "${adv}" of "${item.word}" (adverbs of manner come on day ${ADVERB_MANNER_DAY})`, fix: `Rewrite the sentence with the adjective ("He is careful") or with "well" / "fast", or explain "${adv}" in the \`glossary\` of a read_passage.` });
  }
  // week 26-27: the -ing forms of the bank verbs, the verbs that take -ing (forms.pattern), uncountable nouns and adjectives
  const ingForms = new Set<string>(), ingVerbs = new Set<string>(), uncountable = new Set<string>(), allAdjectives = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos === "verb") {
      for (const f of surfaceForms(item)) if (/ing$/.test(f) && f !== item.word.toLowerCase()) ingForms.add(f);
      if (item.forms?.pattern === "ing") for (const f of surfaceForms(item)) if (!/ing$/.test(f)) ingVerbs.add(f);
    }
    if (item.pos === "noun" && item.countability === "uncountable") uncountable.add(item.word.toLowerCase());
    if (item.pos === "adjective") allAdjectives.add(item.word.toLowerCase());
  }
  out.set("was / were + -ing", { structure: "past-continuous", day: PAST_CONTINUOUS_DAY, verbs: ingForms, what: '"was / were" + a verb-ing (the past continuous: I was cooking)', fix: `Rewrite the sentence in the past simple ("I cooked") or explain the form in the \`glossary\` of a read_passage.` });
  out.set("used to", { structure: "used-to", day: USED_TO_DAY, what: '"used to" (a past habit that is over)', fix: `Rewrite the sentence in the past simple with a time word ("I played football when I was six") or explain it in the \`glossary\` of a read_passage.` });
  out.set("verb + -ing", { structure: "gerund-infinitive", day: GERUND_DAY, verbs: ingForms, adjectives: ingVerbs, what: '"enjoy / finish / stop / mind ..." + a verb-ing (enjoy swimming)', fix: `Use a noun ("I enjoy football") or "like" + -ing (taught), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("a little + noun", { structure: "few-little", day: FEW_LITTLE_DAY, verbs: uncountable, adjectives: allAdjectives, what: '"a little" before an uncountable noun (a little water); "a little shy" is older (day 89)', fix: `Use "some" ("some water") or "very" / no word ("I am tired"), or explain it in the \`glossary\` of a read_passage.` });
  out.set("because of", { structure: "so-because", day: SO_BECAUSE_DAY, what: '"because of" + a noun', fix: `Use "because" + a clause ("because it rained"), or explain "because of" in the \`glossary\` of a read_passage.` });
  // weeks 28-29: conditionals, time clauses and the present continuous for the future (sentence-level keys, see usedForms)
  const finite = new Set<string>(["am", "is", "are", "was", "were", "have", "has", "had", "do", "does", "did", "can", "will", "must", "should"]);
  for (const { item } of ctx.bank.values()) if (item.pos === "verb") for (const f of surfaceForms(item)) if (!/ing$/.test(f)) finite.add(f);
  out.set("if + clause", { structure: "zero-conditional", day: ZERO_CONDITIONAL_DAY, what: 'a condition with "if" (If you heat ice, it melts)', fix: `Rewrite the sentence with "when" + the present ("When it is hot, we swim") or as two sentences, or explain "if" in the \`glossary\` of a read_passage.` });
  out.set("when / before / after + clause (time clause)", { structure: "time-clauses", day: TIME_CLAUSES_DAY, verbs: finite, what: 'a time clause: when + the present in a sentence about the future, or before / after + a clause (I will call you when I arrive; before I eat)', fix: `Use before / after + a noun ("after lunch", "before school") or two sentences ("I will arrive. Then I will call you"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("if / unless + will", { structure: "first-conditional", day: FIRST_CONDITIONAL_DAY, what: 'the first conditional (if + present, will) and "unless"', fix: `Keep both halves in the present for a general fact ("If it rains, the road is wet"), or use two sentences, or explain the form in the \`glossary\` of a read_passage.` });
  out.set("present continuous (future)", { structure: "present-continuous-future", day: PC_FUTURE_DAY, verbs: ingForms, what: "the present continuous with a future time expression (I am meeting Ann on Friday)", fix: `Use "going to" or "will" ("I am going to meet Ann on Friday"), or explain the form in the \`glossary\` of a read_passage.` });
  // weeks 30-31: would beyond would like (204), if I were (205), could / was able to for past ability (211); sentence-level keys, see usedForms
  // weeks 32-33: as ... as (220) and the present passive (225); sentence-level keys, see usedForms
  out.set("as ... as", { structure: "as-as", day: AS_AS_DAY, what: '"as" + adjective / adverb + "as" (as tall as)', fix: `Use a comparative ("Leo is taller than Ann") or "the same" is not taught either: say "Leo and Ann are tall", or explain the form in the \`glossary\` of a read_passage.` });
  out.set("would + verb (second conditional)", { structure: "second-conditional", day: SECOND_CONDITIONAL_DAY, what: '"would" / "wouldn\'t" / \'d + a verb other than like (the second conditional: I would buy a house)', fix: `Use "would like" (taught), "want to" or the first conditional ("If I have time, I will go"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("if I were", { structure: "if-i-were", day: IF_I_WERE_DAY, what: '"were" after if I / he / she / it (If I were you, If he were rich)', fix: `Use another verb in the past ("If I had time", "If he lived here"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("could / was able to (past ability)", { structure: "could-able", day: COULD_ABLE_DAY, what: '"could" / "couldn\'t" for past ability and "was / were able to"', fix: `Use "can" in the present ("I can swim") or "managed to" (taught), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("next to", { structure: "prepositions-place", day: PREP_PLACE_DAY, what: '"next to" (beside)', fix: `Use "near" or "between" (taught), or explain "next to" in the \`glossary\` of a read_passage.` });
  // present perfect: every participle of the bank (listed, or the regular -ed form), plus been / gone
  const participles = new Set<string>(["been", "gone"]);
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb") continue;
    const pp = item.forms?.pastParticiple;
    if (pp) for (const x of pp.toLowerCase().split("/")) participles.add(x.trim());
    else for (const f of surfaceForms(item)) if (/ed$/.test(f) && f !== item.word.toLowerCase()) participles.add(f);
  }
  out.set("is / are + participle (passive)", { structure: "passive-present", day: PASSIVE_PRESENT_DAY, verbs: participles, adjectives: allAdjectives, what: 'the present passive (is / are + past participle: Rice is grown in Thailand)', fix: `Use the active with they / people ("They grow rice in Thailand"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("was / were + participle (passive)", { structure: "passive-past", day: PASSIVE_PAST_DAY, verbs: participles, adjectives: allAdjectives, what: 'the past passive (was / were + past participle: The bridge was built two centuries ago)', fix: `Use the active with a subject or they / people ("A king built the bridge", "They built the bridge"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("is / are + subject + participle (passive question)", { structure: "passive-question", day: PASSIVE_QUESTION_DAY, verbs: participles, adjectives: allAdjectives, what: 'a passive question (Is it made of wood? When was the bridge built?)', fix: `Ask with an active verb ("What does Leo say about the table?", "Do people grow rice here?"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("have + participle", { structure: "present-perfect", day: PRESENT_PERFECT_DAY, verbs: participles, what: '"have / has" + a past participle (I have visited, she has never eaten)', fix: `Rewrite the sentence in the past simple ("I visited Mali") or the present, or explain the present perfect in the \`glossary\` of a read_passage.` });
  out.set("have question", { structure: "present-perfect-question", day: PP_QUESTION_DAY, verbs: participles, what: 'a present perfect question or short answer (Have you ...? Yes, I have. No, I haven\'t)', fix: `Use a statement ("I have visited Mali"), or explain the question in the \`glossary\` of a read_passage.` });
  // weeks 39b-40 (phase 4): sentence-level keys, see usedForms
  out.set("there was / will be", { structure: "there-was-will-be", day: THERE_WAS_DAY, what: '"there was / were / will be" (what existed or will exist; questions Was there ...? Will there be ...?)', fix: `Use "there is / are" for now, or "had" / "will have" with a subject ("The town had a fire", "The park will have a market"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("reflexive pronoun", { structure: "reflexives", day: REFLEXIVES_DAY, what: "a reflexive pronoun (myself, himself, themselves, by myself)", fix: `Use "alone" or a plain object ("Leo made it alone", "She hurt her hand"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("had + participle (past perfect)", { structure: "past-perfect", day: PAST_PERFECT_DAY, verbs: participles, adjectives: verbBases, what: "the past perfect (had / 'd + past participle: The bus had left)", fix: `Use the past simple with before / after ("The bus left before we arrived"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("when + past perfect", { structure: "past-perfect-story", day: PAST_PERFECT_STORY_DAY, verbs: participles, what: "the past perfect with a when clause (When we arrived, the bus had left)", fix: `Use by the time / before ("By the time we arrived, the bus had left"), or explain the form in the \`glossary\` of a read_passage.` });
  // weeks 41-42 (phase 4): sentence-level keys, see usedForms
  out.set("have been + -ing (present perfect continuous)", { structure: "present-perfect-continuous", day: PP_CONTINUOUS_DAY, verbs: ingForms, what: "the present perfect continuous (have / has been + verb-ing: I have been learning English)", fix: `Use the present perfect simple with for / since ("I have learned English for a year") or the present ("I am learning English"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("has been + participle (perfect passive)", { structure: "perfect-passive", day: PERFECT_PASSIVE_DAY, verbs: participles, adjectives: allAdjectives, what: "the perfect passive (has / have been + past participle: The library has been repaired)", fix: `Use the past passive with a time ("The library was repaired last week") or the active present perfect ("Workers have repaired the library"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("said / told + clause (reported statement)", { structure: "reported-statements", day: REPORTED_STATEMENTS_DAY, verbs: finite, what: "a reported statement (said (that) / told + person (that) + a clause: He said that he was tired)", fix: `Use a direct quote (He said: "I am tired.") or tell it as a fact ("He was tired"); says + a present clause is free ("Rose says the film is good").` });
  out.set("asked if / where + clause (reported question)", { structure: "reported-questions", day: REPORTED_QUESTIONS_DAY, what: "a reported question (asked (me) if / whether / where + a clause: She asked if I was ready)", fix: `Use a direct quote (She asked: "Are you ready?") or a fact ("She wanted to know the time" is not taught: ask it directly).` });
  out.set("Do you know where + clause (indirect question)", { structure: "reported-questions", day: REPORTED_QUESTIONS_DAY, what: "an indirect question (Do you know where the bank is? Can you tell me what time it is? I wonder if ...)", fix: `Ask the direct question ("Where is the bank?"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("told + person + to (reported command)", { structure: "reported-commands", day: REPORTED_COMMANDS_DAY, what: "a reported command (told + person + (not) to, asked + person + not to: The doctor told me to rest)", fix: `Use a direct quote (The doctor said: "Rest.") or ask + person + to (phase 3: "She asked me to help").` });
  out.set("in order to / so that (purpose)", { structure: "purpose", day: PURPOSE_DAY, what: "a purpose link (in order to + verb, so that + a clause: I left early so that I could get a seat)", fix: `Use to + verb (old and free: "I left early to get a seat"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("it is + adjective + to (it-adj-to)", { structure: "it-adj-to", day: IT_ADJ_TO_DAY, verbs: verbBases, adjectives: allAdjectives, what: "It is + adjective + to + verb (It is important to save water)", fix: `Use a verb-ing subject ("Saving water is important") or the adjective alone ("It is easy"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("would have + participle (third conditional)", { structure: "third-conditional", day: THIRD_CONDITIONAL_DAY, verbs: participles, what: "the third conditional (would / wouldn't have + past participle: I would have gone)", fix: `Tell what happened in the past simple ("Nan forgot her phone, so she missed the flight"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("would've / 'd have + participle (third conditional, spoken)", { structure: "third-conditional-regret", day: THIRD_CONDITIONAL_REGRET_DAY, verbs: participles, what: "the spoken third conditional (would've, I'd have + past participle)", fix: `Write the full form "would have" (taught on day ${THIRD_CONDITIONAL_DAY}), or explain the form in the \`glossary\` of a read_passage.` });
  const pastForms = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb") continue;
    const past = item.forms?.past;
    if (past) for (const x of past.toLowerCase().split("/")) pastForms.add(x.trim());
    else for (const f of surfaceForms(item)) if (/ed$/.test(f) && f !== item.word.toLowerCase()) pastForms.add(f);
  }
  out.set("should have + participle", { structure: "should-have", day: SHOULD_HAVE_DAY, verbs: participles, what: "should / shouldn't have + past participle (I should have gone to bed earlier)", fix: `Use the past simple and "should" for advice now ("I went to bed late. I should go to bed earlier"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("wish + clause", { structure: "wish", day: WISH_DAY, verbs: pastForms, what: "wish + a clause (I wish I had more time, I wish I could swim, If only ...)", fix: `Use "I want" / "I would like" ("I want more time"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("must / might / can't have + participle (deduction)", { structure: "perfect-modals-deduction", day: PERFECT_MODALS_DAY, verbs: participles, what: "a perfect modal for a guess about the past (must / might / can't / could have + past participle: He must have been tired)", fix: `Use "I think" / "maybe" + the past simple ("Maybe he was tired"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set(", who / which (non-defining relative)", { structure: "non-defining-relative", day: NON_DEFINING_DAY, nouns: nounWords, verbs: verbForms, what: "a non-defining relative clause (a comma + who / which / where / whose: My friend, who lives in Chiang Mai, is a nurse)", fix: `Use two sentences ("My friend lives in Chiang Mai. She is a nurse"), or explain the form in the \`glossary\` of a read_passage.` });
  // weeks 49-50 (phase 4): sentence-level keys, see usedForms
  const usedToObjects = new Set<string>([...ingForms, ...nounWords, ...allAdjectives]);
  out.set("have / get + thing + participle (causative)", { structure: "have-something-done", day: HAVE_SOMETHING_DONE_DAY, verbs: participles, what: "have / get something done (have / get + a thing + past participle: I had my hair cut)", fix: `Say who did it with an active verb ("The hairdresser cut my hair") or use go to + a place ("I went to the hairdresser's"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("be / get used to + noun / -ing", { structure: "be-used-to", day: BE_USED_TO_DAY, verbs: usedToObjects, adjectives: verbBases, what: "be / get used to + a noun or verb-ing (I am used to the heat. She is getting used to driving)", fix: `Use "It is normal for me" / "I like it now" or the past habit used to + a base verb (taught: "I used to live in Chiang Mai"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set("Why don't we + verb (suggestion)", { structure: "suggestions-shall", day: SUGGESTIONS_DAY, verbs: verbBases, what: "a suggestion with Why don't we + a base verb (Why don't we take a taxi?)", fix: `Use "We can ..." or "Do you want to ...?", or explain the form in the \`glossary\` of a read_passage.` });
  out.set("Let's (suggestion)", { structure: "suggestions-shall", day: SUGGESTIONS_DAY, what: "a suggestion with Let's + a base verb (Let's have a break)", fix: `Use "We can ..." or "Do you want to ...?" ("Do you want to have a break?"), or explain "let's" in the \`glossary\` of a read_passage.` });
  out.set("How about + -ing (suggestion)", { structure: "suggestions-shall", day: SUGGESTIONS_DAY, verbs: ingForms, what: "a suggestion with How about + verb-ing (How about going to the beach?)", fix: `Use "Do you want to ...?" ("Do you want to go to the beach?"), or explain the form in the \`glossary\` of a read_passage.` });
  out.set(", isn't it? (question tag)", { structure: "question-tags", day: QUESTION_TAGS_DAY, what: "a question tag (It's cold, isn't it? You work here, don't you?)", fix: `Ask a plain yes / no question ("Is it cold?"), or explain the tag in the \`glossary\` of a read_passage.` });
  out.set("reported time / place words", { structure: "reported-time-place", day: REPORTED_TIME_PLACE_DAY, verbs: finite, what: "a time word of a report told later (that day, the next day, the day before, the previous week) in a reported statement", fix: `Keep the words of the speaker in a direct quote (He said: "I will come tomorrow."), or tell it as a fact with a day ("He came on Friday").` });
  out.set("more + adjective", { structure: "comparative-more", day: COMPARATIVE_MORE_DAY, adjectives: moreAdj, what: 'the comparative with "more" + a long adjective (more expensive)', fix: `Rewrite the sentence without a comparison, or explain "more" in the \`glossary\` of a read_passage.` });
  out.set("most + adjective", { structure: "superlative", day: SUPERLATIVE_DAY, adjectives: mostAdj, what: `the superlative with "most" + a long adjective (the most expensive; superlatives come on day ${SUPERLATIVE_DAY})`, fix: `Rewrite the sentence without a superlative, or explain "most" in the \`glossary\` of a read_passage.` });
  return out;
}

const NOUN_CONTEXT = new Set(["a", "an", "the", "my", "your", "his", "her", "its", "our", "their", "this", "that", "these", "those", "some", "any", "no", "many", "all",
  "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]);

/** Every English text a learner reads or hears, field by field: learnerEnglish plus the alternative accepted answers that it leaves out. */
export function checkedEnglish(ex: Exercise): LearnerField[] {
  // a bare comma list of words ("Walked, looked, played, called.") is a sound drill for the grammar gates, not a sentence
  if (ex.type === "repeat_after_me" && /^[A-Za-z']+(?:, [A-Za-z']+){2,}\.?$/.test(ex.text)) return [{ field: "text", text: ex.text, drill: true }];
  const list = (name: string, xs: readonly string[], from = 0): LearnerField[] => xs.slice(from).map((text, i) => ({ field: `${name}[${i + from}]`, text }));
  switch (ex.type) {
    case "translate_th_en": return [...learnerEnglish(ex), ...list("accept", ex.accept, 1)];
    case "dictation": return [...learnerEnglish(ex), ...list("accept", ex.accept ?? [])];
    case "arrange_words": return [...learnerEnglish(ex), ...list("accept", ex.accept ?? [])];
    default: return learnerEnglish(ex);
  }
}

/**
 * An extra accepted answer: never shown to the learner as a model, it only stops a learner who knows more from being marked
 * wrong, so it is exempt from every grammar gate (and from "grammar-note-required"). The model answer is the exercise's
 * `answer` (arrange_words), `audioText` (dictation) and `accept[0]` (translate_th_en); everything else in an `accept` list is extra.
 */
export function isExtraAccept(ex: Exercise, field: string): boolean {
  if (!field.startsWith("accept[")) return false;
  return !(ex.type === "translate_th_en" && field === "accept[0]");
}

type Gates = Map<string, GrammarGate & { base?: string }>;

/** The gated forms `text` uses, in reading order, once each (whatever the day). */
export function usedForms(text: string, gate: Gates, allowed: ReadonlySet<string> = new Set(), allowedStructures: ReadonlySet<string> = new Set()): string[] {
  const tokens = tokenize(text);
  const found: string[] = [];
  // requests: Can I / Can we ... and Can you ... please (a plain "Can you swim?" is the ability question)
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const g = gate.get("can (request)");
    if (g && !found.includes("can (request)") && !allowedStructures.has(g.structure) && (/\bcan\s+(i|we)\b/i.test(sentence) || (/\bcan\s+you\b/i.test(sentence) && /\bplease\b/i.test(sentence)))) found.push("can (request)");
  }
  // going to + verb (statements, questions, negatives) and want / need / like to + verb: sentence-level keys
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const t = tokenize(sentence);
    const gt = gate.get("going to + verb"), gq = gate.get("going to (question or negative)"), wt = gate.get("want to + verb");
    t.forEach((w, i) => {
      if (gt && w === "going" && t[i + 1] === "to" && gt.verbs?.has(t[i + 2] ?? "")) {
        if (!allowedStructures.has(gt.structure) && !found.includes("going to + verb")) found.push("going to + verb");
        const question = i >= 2 && ["am", "is", "are"].includes(t[i - 2]) && t[i - 1] !== "not"; // "Are you going to", "Is Leo going to", "What are you going to"
        const negative = t[i - 1] === "not";
        if (gq && (question || negative) && !allowedStructures.has(gq.structure) && !found.includes("going to (question or negative)")) found.push("going to (question or negative)");
      }
      const hp = gate.get("have + participle"), hq = gate.get("have question");
      if (hp && (w === "have" || w === "has")) {
        let j = i + 1;
        while (["not", "never", "already", "just", "ever", "also", "always", "still", "really", "yet"].includes(t[j] ?? "")) j++;
        if (i > 0 && hp.verbs?.has(t[j] ?? "") && !allowedStructures.has(hp.structure) && !found.includes("have + participle")) found.push("have + participle");
        const startsQuestion = (i === 0 || QW_BEFORE_HAVE.has(t[i - 1] ?? "")) && t[i + 1] !== "to" && !hq?.verbs?.has(t[i + 1] ?? "") && t.slice(i + 2, i + 7).some((x) => hq?.verbs?.has(x));
        if (hq && startsQuestion && !allowedStructures.has(hq.structure) && !found.includes("have question")) found.push("have question");
      }
      if (hq && t.length <= 5 && (t[t.length - 1] === "have" || t[t.length - 1] === "has" || (t[t.length - 1] === "not" && (t[t.length - 2] === "have" || t[t.length - 2] === "has"))) && (t[0] === "yes" || t[0] === "no") && t.some((x) => ["i", "you", "he", "she", "we", "they", "it"].includes(x)) && i === t.length - 1 && !allowedStructures.has(hq.structure) && !found.includes("have question")) found.push("have question");
      const pc = gate.get("was / were + -ing"), ut = gate.get("used to"), vi = gate.get("verb + -ing"), al = gate.get("a little + noun"), bo = gate.get("because of");
      if (pc && (w === "was" || w === "were" || w === "wasn't" || w === "weren't") && pc.verbs?.has(t[i + 1] === "not" || t[i + 1] === "never" ? (t[i + 2] ?? "") : (t[i + 1] ?? "")) && !allowedStructures.has(pc.structure) && !found.includes("was / were + -ing")) found.push("was / were + -ing");
      if (ut && (w === "used" || w === "use") && t[i + 1] === "to" && !(w === "use" && !["did", "didn't", "didnt"].includes(t[i - 1] ?? "") && t[i - 2] !== "did") && !allowedStructures.has(ut.structure) && !found.includes("used to")) found.push("used to");
      if (vi && vi.adjectives?.has(w) && vi.verbs?.has(t[i + 1] ?? "") && !allowedStructures.has(vi.structure) && !found.includes("verb + -ing")) found.push("verb + -ing");
      if (al && w === "little" && t[i - 1] === "a" && al.verbs?.has(t[i + 1] ?? "") && !allowedStructures.has(al.structure) && !found.includes("a little + noun")) found.push("a little + noun");
      if (bo && w === "because" && t[i + 1] === "of" && !allowedStructures.has(bo.structure) && !found.includes("because of")) found.push("because of");
      const tj = gate.get("too + adjective"), ae = gate.get("adjective + enough");
      if (tj && w === "too" && tj.adjectives?.has(t[i + 1] ?? "") && !allowedStructures.has(tj.structure) && !found.includes("too + adjective")) found.push("too + adjective");
      if (ae && w === "enough" && ae.adjectives?.has(t[i - 1] ?? "") && !allowedStructures.has(ae.structure) && !found.includes("adjective + enough")) found.push("adjective + enough");
      const nt = gate.get("next to");
      if (nt && w === "next" && t[i + 1] === "to" && !allowedStructures.has(nt.structure) && !found.includes("next to")) found.push("next to");
      const mm = gate.get("much + noun");
      if (mm && w === "much" && mm.verbs?.has(t[i + 1] ?? "") && !["too", "so", "as", "very"].includes(t[i - 1] ?? "") && !allowedStructures.has(mm.structure) && !found.includes("much + noun")) found.push("much + noun");
      const ht = gate.get("have to + verb");
      const pf = gate.get("had to / will have to + verb");
      if (ht && pf && ["have", "has", "had"].includes(w) && t[i + 1] === "to" && ht.verbs?.has(t[i + 2] ?? "")) {
        const separate = w === "had" || t.slice(Math.max(0, i - 3), i).includes("will");
        const key = separate ? "had to / will have to + verb" : "have to + verb";
        const g = separate ? pf : ht;
        if (!allowedStructures.has(g.structure) && !found.includes(key)) found.push(key);
      }
      if (wt && WANT_VERBS.has(w) && t[i + 1] === "to" && wt.verbs?.has(t[i + 2] ?? "") && !allowedStructures.has(wt.structure) && !found.includes("want to + verb")) found.push("want to + verb");
    });
  }
  // weeks 36-37: the phrasal verbs of the bank (one key per entry, see gates)
  const phrasalKeys = [...gate.entries()].flatMap(([key, g]): [string, PhrasalEntry][] => (g.phrasal ? [[key, g.phrasal]] : []));
  // weeks 28-29: if + clause (190), time clauses (191), if / unless + will (197), the present continuous for the future (198)
  for (const raw of text.split(/(?<=[.!?])\s+|\n+/)) {
    const s = raw.replace(/[’]/g, "'").toLowerCase();
    const add = (key: string, hit: boolean) => {
      const g = gate.get(key);
      if (g && hit && !allowedStructures.has(g.structure) && !found.includes(key)) found.push(key);
    };
    if (phrasalKeys.length > 0) for (const use of phrasalUses(phrasalTokens(raw), phrasalKeys.map(([, e]) => e), NAME_WORDS)) add(phrasalKeys.find(([, e]) => e === use.entry)![0], true);
    const condition = hasConditionIf(s);
    add("if + clause", condition);
    add("when / before / after + clause (time clause)", hasFutureWhenClause(s) || hasBeforeAfterClause(s, gate.get("when / before / after + clause (time clause)")?.verbs ?? new Set()));
    add("if / unless + will", /\bunless\b/.test(s) || (condition && (/\b(?:will|won't)\b|'ll\b/.test(s))));
    add("as ... as", hasAsAs(s));
    const pv = gate.get("is / are + participle (passive)");
    add("is / are + participle (passive)", !!pv && hasPresentPassive(s, pv.verbs ?? new Set(), pv.adjectives ?? new Set()));
    const pp = gate.get("was / were + participle (passive)");
    add("was / were + participle (passive)", !!pp && hasPastPassive(s, pp.verbs ?? new Set(), pp.adjectives ?? new Set()));
    const rs = gate.get("who / which / that + verb (relative clause)");
    const rel = rs ? relativeClauses(s, rs.nouns ?? new Set(), rs.verbs ?? new Set()) : [];
    add("who / which / that + verb (relative clause)", rel.includes("subject"));
    add("who / which / that + subject + verb (object relative)", rel.includes("object"));
    const ww = gate.get("where / whose (relative clause)");
    add("where / whose (relative clause)", !!ww && hasWhereWhoseRelative(s, ww.nouns ?? new Set(), ww.verbs ?? new Set()));
    const pq = gate.get("is / are + subject + participle (passive question)");
    add("is / are + subject + participle (passive question)", !!pq && hasPassiveQuestion(s, pq.verbs ?? new Set(), pq.adjectives ?? new Set()));
    add("would + verb (second conditional)", hasWouldBeyondLike(s));
    add("might / may (possibility)", hasMightMay(raw));
    add("must be / can't be (deduction)", hasMustCantDeduction(s));
    add("if I were", hasUnrealWere(s));
    add("could / was able to (past ability)", hasPastAbility(s));
    add("present continuous (future)", isPresentContinuousFuture(s, gate.get("present continuous (future)")?.verbs));
    add("there was / will be", hasThereWasWillBe(s));
    add("reflexive pronoun", hasReflexive(s));
    const pf = gate.get("had + participle (past perfect)");
    const pastPerfect = !!pf && hasPastPerfect(s, pf.verbs ?? new Set(), pf.adjectives);
    add("had + participle (past perfect)", pastPerfect);
    add("when + past perfect", pastPerfect && /\bwhen\b/.test(s));
    const pc = gate.get("have been + -ing (present perfect continuous)");
    add("have been + -ing (present perfect continuous)", !!pc && hasPresentPerfectContinuous(raw, pc.verbs ?? new Set()));
    const pa = gate.get("has been + participle (perfect passive)");
    add("has been + participle (perfect passive)", !!pa && hasPerfectPassive(raw, pa.verbs ?? new Set(), pa.adjectives ?? new Set()));
    const rg = gate.get("said / told + clause (reported statement)");
    const reported = !!rg && hasReportedStatement(raw, rg.verbs ?? new Set());
    add("said / told + clause (reported statement)", reported);
    add("reported time / place words", reported && SHIFTED_TIME.test(s));
    add("asked if / where + clause (reported question)", hasReportedQuestion(s));
    add("Do you know where + clause (indirect question)", hasIndirectQuestion(s));
    add("told + person + to (reported command)", hasReportedCommand(s));
    add("in order to / so that (purpose)", hasPurposeLink(s));
    const ia = gate.get("it is + adjective + to (it-adj-to)");
    add("it is + adjective + to (it-adj-to)", !!ia && hasItAdjTo(s, ia.adjectives ?? new Set(), ia.verbs ?? new Set()));
    const tc = gate.get("would have + participle (third conditional)");
    add("would have + participle (third conditional)", !!tc && hasThirdConditional(s, tc.verbs ?? new Set()));
    const sh = gate.get("should have + participle");
    add("should have + participle", !!sh && hasShouldHave(s, sh.verbs ?? new Set()));
    const wc = gate.get("wish + clause");
    add("wish + clause", !!wc && hasWishClause(s, wc.verbs ?? new Set()));
    const pm = gate.get("must / might / can't have + participle (deduction)");
    add("must / might / can't have + participle (deduction)", !!pm && hasPerfectModal(s, pm.verbs ?? new Set()));
    const nd = gate.get(", who / which (non-defining relative)");
    add(", who / which (non-defining relative)", !!nd && hasNonDefiningRelative(s, nd.nouns ?? new Set(), nd.verbs ?? new Set()));
    const cv = gate.get("have / get + thing + participle (causative)");
    add("have / get + thing + participle (causative)", !!cv && hasCausative(s, cv.verbs ?? new Set()));
    const bu = gate.get("be / get used to + noun / -ing");
    add("be / get used to + noun / -ing", !!bu && hasBeUsedTo(s, bu.verbs ?? new Set(), bu.adjectives));
    const wd = gate.get("Why don't we + verb (suggestion)");
    add("Why don't we + verb (suggestion)", !!wd && hasWhyDontWe(s, wd.verbs ?? new Set()));
    add("Let's (suggestion)", /\blet's\b/.test(s));
    const ha = gate.get("How about + -ing (suggestion)");
    add("How about + -ing (suggestion)", !!ha && hasHowAboutIng(s, ha.verbs ?? new Set()));
    add(", isn't it? (question tag)", hasQuestionTag(s));
    const tr = gate.get("would've / 'd have + participle (third conditional, spoken)");
    add("would've / 'd have + participle (third conditional, spoken)", !!tr && hasThirdConditionalContracted(s, tr.verbs ?? new Set()));
  }
  // more / most + a bank adjective, and "better than": sentence-level keys
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const t = tokenize(sentence);
    for (const [key, head] of [["more + adjective", "more"], ["most + adjective", "most"]] as const) {
      const g = gate.get(key);
      if (g && !found.includes(key) && !allowedStructures.has(g.structure) && t.some((w, i) => w === head && g.adjectives?.has(t[i + 1] ?? ""))) found.push(key);
    }
    const bt = gate.get("better than");
    if (bt && !found.includes("better than") && !allowedStructures.has(bt.structure) && t.some((w, i) => w === "better" && t[i + 1] === "than")) found.push("better than");
  }
  // read / put / cost with a past time word in the same sentence are the past forms (spelled like the present)
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const t = tokenize(sentence);
    if (!t.some((w) => PAST_TIME_WORDS.has(w))) continue;
    for (const w of SAME_FORM_PAST) {
      const key = `${w} (past)`;
      const g = gate.get(key);
      if (g && t.includes(w) && !allowed.has(w) && !allowedStructures.has(g.structure) && !found.includes(key)) found.push(key);
    }
  }
  tokens.forEach((word, i) => {
    const t = word === "do" && tokens[i + 1] === "not" ? "do not" : word; // the one two-word gate
    const g = gate.get(t);
    if (!g || allowed.has(t) || allowedStructures.has(g.structure) || found.includes(t)) return;
    if (t === "than" && tokens[i - 1] === "more" && /^(one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|hundred)$/.test(tokens[i + 1] ?? "")) return; // "more than one" is a quantity, not a comparison
    if (g.afterBe && !(BE_FORMS.has(tokens[i - 1] ?? "") || (tokens[i - 1] === "not" && BE_FORMS.has(tokens[i - 2] ?? "")))) return;
    if (g.base !== undefined && !g.afterBe && i > 0 && NOUN_CONTEXT.has(tokens[i - 1])) return;
    found.push(t);
  });
  return found;
}

/** The forms of `text` used before their day. */
function early(text: string, day: number, gate: Gates, allowed: ReadonlySet<string>, allowedStructures: ReadonlySet<string>): string[] {
  return usedForms(text, gate, allowed, allowedStructures).filter((f) => gate.get(f)!.day > day);
}

export { gates as grammarGates };

export function checkGrammarNotYet(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const gate = gates(ctx);
  const report = (file: string, id: string, day: number, where: string, forms: string[]) => {
    const lines = forms.map((f) => `"${f}" is ${gate.get(f)!.what}; first allowed on day ${gate.get(f)!.day}`);
    const severity = forms.every((f) => gate.get(f)!.severity === "warning") ? ({ severity: "warning" } as const) : {};
    problems.push({
      rule: GRAMMAR_NOT_YET_RULE, file, id, ...severity,
      message: `${where} uses a form of a grammar point not taught yet by day ${day}: ${lines.join("; ")}. ${[...new Set(forms.map((f) => gate.get(f)!.fix))].join(" ")}`,
    });
  };

  for (const [id, { day }] of ctx.taughtIn) {
    const entry = ctx.bank.get(id);
    entry?.item.examples.forEach((ex, i) => {
      const forms = early(ex.en, day, gate, new Set(), new Set());
      if (forms.length) report(entry.file, id, day, `examples[${i}] "${ex.en}"`, forms);
    });
  }
  // lesson titles and objectives are English the learner reads too; a lesson may name the structures its own cards teach
  for (const { file, lesson } of ctx.lessons) {
    const own = new Set(lesson.sections.flatMap((sec) => sec.exercises).flatMap((ex) => (ex.type === "grammar_note" ? ex.structures : [])));
    const fields: [string, string][] = [["title.en", lesson.title.en], ...lesson.objectives.map((o, i): [string, string] => [`objectives[${i}].en`, o.en])];
    for (const [field, raw] of fields) {
      // "Say the -ed endings: walked, played, called, looked": a sound-word list after a colon is a drill, only the part before it is read
      const at = raw.indexOf(":");
      const tail = at >= 0 ? raw.slice(at + 1) : "";
      const isList = /^[A-Za-z' ,;–\-/]+$/.test(tail) && (tail.match(/[,;–]/g) ?? []).length >= 3;
      const text = isList ? raw.slice(0, at) : raw;
      const forms = early(text, lesson.day, gate, new Set(), own);
      if (forms.length) report(file, `d${String(lesson.day).padStart(3, "0")}`, lesson.day, `${field} "${text}"`, forms);
    }
  }
  for (const { file, day, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        const glossed = new Set(glossedWords(ex).flatMap(tokenize));
        const noteStructures = new Set(ex.type === "grammar_note" ? ex.structures : []); // a note may show the form it explains
        for (const f of checkedEnglish(ex)) {
          if (f.drill || f.bilingual) continue;
          if (isExtraAccept(ex, f.field)) continue;
          const forms = early(f.text, day, gate, glossed, noteStructures);
          if (forms.length) report(file, ex.id, day, `${f.field} "${f.text}"`, forms);
        }
      }
    }
  }
  return problems;
}
