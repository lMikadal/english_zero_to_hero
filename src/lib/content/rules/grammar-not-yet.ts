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
import { ALWAYS_ALLOWED } from "./allowlists";
import { glossedWords, learnerEnglish, type LearnerField } from "./learner-text";
import type { Exercise } from "../schema";
import { surfaceForms, tokenize } from "./lexicon";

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
  but: { day: THIRD_PERSON_S_DAY, what: 'the linking word "but"' },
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
  but: {
    structure: "but", day: THIRD_PERSON_S_DAY, severity: "warning", what: 'the linking word "but" (the curriculum does not give its day: 36 is a placeholder, ask the curriculum owner)',
    fix: `Use two short sentences, or explain "but" in the \`glossary\` of a read_passage.`,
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
  out.set("next to", { structure: "prepositions-place", day: PREP_PLACE_DAY, what: '"next to" (beside)', fix: `Use "near" or "between" (taught), or explain "next to" in the \`glossary\` of a read_passage.` });
  // present perfect: every participle of the bank (listed, or the regular -ed form), plus been / gone
  const participles = new Set<string>(["been", "gone"]);
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb") continue;
    const pp = item.forms?.pastParticiple;
    if (pp) for (const x of pp.toLowerCase().split("/")) participles.add(x.trim());
    else for (const f of surfaceForms(item)) if (/ed$/.test(f) && f !== item.word.toLowerCase()) participles.add(f);
  }
  out.set("have + participle", { structure: "present-perfect", day: PRESENT_PERFECT_DAY, verbs: participles, what: '"have / has" + a past participle (I have visited, she has never eaten)', fix: `Rewrite the sentence in the past simple ("I visited Mali") or the present, or explain the present perfect in the \`glossary\` of a read_passage.` });
  out.set("have question", { structure: "present-perfect-question", day: PP_QUESTION_DAY, verbs: participles, what: 'a present perfect question or short answer (Have you ...? Yes, I have. No, I haven\'t)', fix: `Use a statement ("I have visited Mali"), or explain the question in the \`glossary\` of a read_passage.` });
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
