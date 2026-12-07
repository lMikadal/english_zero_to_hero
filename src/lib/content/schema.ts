// Zod schemas for lesson and vocab files. Keep in sync with docs/CONTENT_SCHEMA.md.
// Every object is strict: unknown keys are errors, so typos in content are caught.
import { z } from "zod";
import { ipaTokens } from "./rules/pronunciation";
import { ROLEPLAY_MAX_GOALS, ROLEPLAY_MAX_TURNS, ROLEPLAY_MIN_TURNS } from "@/lib/answers/roleplay";

export const CEFR_LEVELS = ["preA1", "A1", "A2", "B1", "B2", "C1"] as const;
export const VOCAB_LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
export const SKILLS = ["pronunciation", "listening", "speaking", "reading", "writing"] as const;
export const LESSON_TYPES = ["lesson", "review", "challenge"] as const;

/** Topic slugs from docs/VOCABULARY.md section 3. */
export const TOPICS = [
  "greetings", "people_family", "body_health", "food_drink", "home", "daily_routine", "time_dates",
  "numbers_money", "shopping", "clothes", "places_city", "travel_transport", "work_study",
  "weather_nature", "hobbies_sport", "technology", "feelings", "communication", "function_words",
] as const;

const text = z.string().refine((s) => s.length > 0 && s.trim() === s, "must not be empty or have leading/trailing whitespace");
const thai = text.refine((s) => /[\u0E00-\u0E7F]/.test(s), "must contain Thai characters");
export const bilingual = z.strictObject({ en: text, th: thai });
export const VOCAB_ID_PATTERN = /^v-[a-z0-9]+(-[a-z0-9]+)*$/;
const vocabId = z.string().regex(VOCAB_ID_PATTERN, "vocab id must look like v-word or v-word-pos");
/** `dXXX-<skill>-NN` (lesson) or `cXXX-<skill>-NN` (monthly checkpoint, XXX = afterDay); also used by the attempts API contract. The validator checks that a file only holds ids of its own kind. */
export const EXERCISE_ID_PATTERN = /^[dc]\d{3}-(pron|listen|speak|read|write|vocab)-\d{2}$/;
const exerciseId = z.string().regex(EXERCISE_ID_PATTERN, "exercise id must look like dXXX-<skill>-NN (lesson) or cXXX-<skill>-NN (checkpoint), skill = pron|listen|speak|read|write|vocab");
const choiceIndex = z.number().int().nonnegative();

const base = {
  id: exerciseId,
  instruction: z.strictObject({ th: thai, en: text.optional() }),
  /** Phoneme codes (same alphabet as `phoneme_intro.phoneme`); when present they define the exercise's `phoneme:` tags. */
  phonemes: z.array(text).min(1).optional(),
};

export const phonemeIntroSchema = z.strictObject({
  ...base, type: z.literal("phoneme_intro"),
  phoneme: text, ipa: text, tipTh: thai, examples: z.array(text).min(1),
});
export const minimalPairSchema = z.strictObject({
  ...base, type: z.literal("minimal_pair"),
  pairs: z.array(z.strictObject({ a: text, b: text, answer: z.enum(["a", "b"]) })).min(1),
});
export const repeatAfterMeSchema = z.strictObject({
  ...base, type: z.literal("repeat_after_me"), text, ipa: text.optional(),
});
export const listenChooseSchema = z.strictObject({
  ...base, type: z.literal("listen_choose"),
  audioText: text, question: bilingual, choices: z.array(text).min(2), answer: choiceIndex,
});
/** `strict: true` turns off the contraction / digit folding for this item (case and punctuation are still ignored). */
const strict = z.boolean().optional();
export const dictationSchema = z.strictObject({
  ...base, type: z.literal("dictation"), audioText: text, accept: z.array(text).min(1).optional(), strict,
});
export const shadowingSchema = z.strictObject({
  ...base, type: z.literal("shadowing"), lines: z.array(text).min(1),
});
/**
 * What the learner ticks after a challenge task (free_write, speak_answer): short items, Thai required, English optional.
 * The ticks are stored in the attempt's answer (`checklist: boolean[]`, one per item), never scored.
 */
export const CHECKLIST_MIN = 2;
export const CHECKLIST_MAX = 10;
const checklist = z.array(z.strictObject({ th: thai, en: text.optional() })).min(CHECKLIST_MIN).max(CHECKLIST_MAX).optional();
export const speakAnswerSchema = z.strictObject({
  ...base, type: z.literal("speak_answer"),
  prompt: text, sampleAnswer: text, keywords: z.array(text).min(1).optional(), checklist,
});
/** One scripted turn: what the partner says (shown and voiced), a model reply shown after the learner's own, and an optional Thai hint for the reply. */
export const roleplayTurnSchema = z.strictObject({
  partner: z.strictObject({ en: text, th: thai.optional() }),
  sample: bilingual,
  hint: z.strictObject({ th: thai }).optional(),
});
/**
 * `turns`: the scripted conversation (no AI). Absent = not playable yet (the player shows "ยังไม่รองรับ"); `aiRole` is kept
 * for a later AI mode. `goals` are what the learner ticks at the end.
 */
export const roleplaySchema = z.strictObject({
  ...base, type: z.literal("roleplay"),
  scenario: bilingual, aiRole: text, goals: z.array(bilingual).min(1).max(ROLEPLAY_MAX_GOALS),
  turns: z.array(roleplayTurnSchema).min(ROLEPLAY_MIN_TURNS).max(ROLEPLAY_MAX_TURNS).optional(),
});
export const readPassageSchema = z.strictObject({
  ...base, type: z.literal("read_passage"),
  text, glossary: z.record(z.string(), thai).optional(),
  questions: z.array(z.strictObject({ question: bilingual, choices: z.array(text).min(2), answer: choiceIndex })).min(1),
});
/** `statementOnly: true` tells rule "arrange-question" that the yes/no question built from the same tiles is NOT an accepted answer here. */
export const arrangeWordsSchema = z.strictObject({
  ...base, type: z.literal("arrange_words"), words: z.array(text).min(2), answer: text, accept: z.array(text).min(1).optional(),
  statementOnly: z.boolean().optional(),
});
export const fillBlankSchema = z.strictObject({
  ...base, type: z.literal("fill_blank"), text, answer: z.array(text).min(1), strict,
});
export const translateThEnSchema = z.strictObject({
  ...base, type: z.literal("translate_th_en"), th: thai, accept: z.array(text).min(1), strict,
});
export const freeWriteSchema = z.strictObject({
  ...base, type: z.literal("free_write"),
  prompt: text, minWords: z.number().int().positive(), rubric: z.array(text).min(1).optional(), checklist,
});
export const vocabMatchSchema = z.strictObject({
  ...base, type: z.literal("vocab_match"),
  pairs: z.array(z.strictObject({ vocabId })).min(2),
});
export const spellWordSchema = z.strictObject({
  ...base, type: z.literal("spell_word"), vocabId,
});
/** `samples`: one or two model sentences shown after the learner's own (before the self-rating). Absent = the bank entry's first two examples. */
export const useInSentenceSchema = z.strictObject({
  ...base, type: z.literal("use_in_sentence"), vocabId, prompt: text, samples: z.array(bilingual).min(1).max(2).optional(),
});

/**
 * A grammar explanation card: displayed, no question, no attempt, no score (like phoneme_intro). `structures` are ids of
 * the gate table in rules/grammar-not-yet.ts (GRAMMAR_STRUCTURES); `table` rows are cells (the first row may be a header);
 * `examples` are voiced like every other English example.
 * An IDIOM BOX (phase 4) is a grammar_note with `structures: ["idiom"]` (IDIOM_STRUCTURE, not a grammar structure: no gate,
 * no grammar day, not in the word bank or SRS): `table` = header + 1-2 rows [idiom, Thai meaning], `examples` = one per idiom
 * in table order. The shape is checked by rules/idiom-note.ts; the card shows the label "สำนวน".
 */
export const grammarNoteSchema = z.strictObject({
  ...base, type: z.literal("grammar_note"),
  titleTh: thai, bodyTh: thai,
  table: z.array(z.array(text).min(1)).min(1).optional(),
  examples: z.array(bilingual).min(1).max(6),
  structures: z.array(text).min(1),
});

export const exerciseSchema = z.discriminatedUnion("type", [
  phonemeIntroSchema, minimalPairSchema, repeatAfterMeSchema, listenChooseSchema, dictationSchema,
  shadowingSchema, speakAnswerSchema, roleplaySchema, readPassageSchema, arrangeWordsSchema,
  fillBlankSchema, translateThEnSchema, freeWriteSchema, vocabMatchSchema, spellWordSchema,
  useInSentenceSchema, grammarNoteSchema,
]);
export const EXERCISE_TYPES = exerciseSchema.options.map((o) => o.shape.type.value);

export const sectionSchema = z.strictObject({
  skill: z.enum(SKILLS), title: bilingual, exercises: z.array(exerciseSchema).min(1),
});

export const lessonSchema = z.strictObject({
  day: z.number().int().min(1).max(365),
  phase: z.number().int().min(1).max(4),
  week: z.number().int().min(1).max(53),
  type: z.enum(LESSON_TYPES),
  cefr: z.enum(CEFR_LEVELS),
  title: bilingual,
  objectives: z.array(bilingual).min(1),
  estimatedMinutes: z.number().int().positive(),
  vocab: z.array(vocabId),
  sections: z.array(sectionSchema).min(1),
});

export const vocabItemSchema = z.strictObject({
  id: vocabId,
  word: text,
  pos: text,
  oxford: z
    // list "none": not in the Oxford 3000/5000 (checked against the real list by `pnpm vocab:oxford`); level is then the course's own estimate
    .strictObject({ list: z.enum(["3000", "5000", "none"]), level: z.enum(VOCAB_LEVELS) })
    .refine((o) => (o.list === "5000" ? o.level === "B2" || o.level === "C1" : o.level !== "C1"), {
      message: "Oxford 3000 (and a word outside the lists) covers A1-B2 and Oxford 5000 covers B2-C1",
      path: ["level"],
    }),
  ipa: z.strictObject({ us: text, uk: text }),
  th: thai,
  topics: z.array(
    z.enum(TOPICS, { error: (iss) => `unknown topic "${String(iss.input)}" (see docs/VOCABULARY.md section 3)` }),
  ).min(1),
  examples: z.array(bilingual).min(1),
  collocations: z.array(text).optional(),
  forms: z.record(z.string(), text).optional(),
  /** Nouns only: "uncountable" (rice, advice: no a / an, no plural, much not many), "countable", or "both" (coffee, fish). Unmarked = not checked. */
  countability: z.enum(["countable", "uncountable", "both"]).optional(),
});
export const vocabFileSchema = z.array(vocabItemSchema);

// --- sound drill files: content/drills/phoneme-<code>.json (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง") -----------------------

/** A sound drill file's phoneme code: the same code as `phoneme_intro.phoneme`, lower-case letters only (it is in the file name and the ids). */
export const PHONEME_DRILL_CODE_PATTERN = /^[a-z]+$/;
/** The kind segment of a drill id, one per allowed exercise type. */
export const PHONEME_DRILL_KINDS = { minimal_pair: "pair", listen_choose: "listen", repeat_after_me: "say" } as const;
/**
 * `p<code>-<kind>-NN` (kind = pair | listen | say): never a lesson (`d…`), checkpoint (`c…`) or generated (`g.…`) id, and the
 * second segment is never `vocab` (attemptSkill reads that as a vocabulary item). Also used by the attempts API contract.
 */
export const PHONEME_DRILL_ID_PATTERN = /^p([a-z]+)-(pair|listen|say)-\d{2}$/;
export const isPhonemeDrillId = (id: string): boolean => PHONEME_DRILL_ID_PATTERN.test(id);
export function phonemeDrillIdKind(id: string): { code: string; kind: string } | null {
  const m = PHONEME_DRILL_ID_PATTERN.exec(id);
  return m ? { code: m[1], kind: m[2] } : null;
}
const DRILL_VOWEL = /^[aeiouæɑɒɔəɛɜɪʊʌɐ]/;
/**
 * A sound of a drill file between slashes: phonemes as the bank writes them. No tie bar or combining mark (t͡ʃ, ɑ̃: the bank
 * writes tʃ and has no nasal vowels, so such a symbol never matches) and no r after a vowel (/ɑːr/: the checks read the
 * r-coloured US vowel as the vowel itself, so "r" would never match).
 */
const ipaSymbol = z.string().regex(/^\/[^\s/]+\/$/, "must be one IPA symbol between slashes, e.g. /θ/")
  .refine((s) => !/\p{M}/u.test(s), "no tie bar or combining mark: write the phonemes as the bank does (tʃ, not t͡ʃ)")
  .refine((s) => !ipaTokens(s).some((t, i, all) => t === "r" && i > 0 && DRILL_VOWEL.test(all[i - 1])), "no r after a vowel (/ɑːr/): the checks read an r-coloured vowel as the vowel, write /ɑː/");
const hasVowel = (s: string) => ipaTokens(s).some((t) => DRILL_VOWEL.test(t));
const drillFields = {
  id: z.string().regex(PHONEME_DRILL_ID_PATTERN, "drill exercise id must look like p<code>-<pair|listen|say>-NN, e.g. pth-pair-01"),
  /** Required here (optional in lessons): it must name the file's sound (rule "phoneme-drill"), so every attempt gets its tag. */
  phonemes: z.array(text).min(1),
  /** 1 easy .. 3 hard: a drill and a retest are each shown easy to hard. */
  difficulty: z.number().int().min(1).max(3),
};
/** The exercise types a sound drill may hold: existing types only (no new component). */
export const phonemeDrillExerciseSchema = z.discriminatedUnion("type", [
  minimalPairSchema.extend(drillFields), listenChooseSchema.extend(drillFields), repeatAfterMeSchema.extend(drillFields),
]);
export const phonemeDrillSchema = z.strictObject({
  phoneme: z.string().regex(PHONEME_DRILL_CODE_PATTERN, "phoneme code must be lower-case letters (the code of phoneme_intro.phoneme)"),
  /** The file's sound as the lessons write it (US): one phoneme (/θ/) or a sequence (/st/, /ɪz/); rule phoneme-drill reads it. */
  ipa: ipaSymbol,
  /** The UK symbol of the same sound when the bank writes it differently (/ɑː/ US, /ɒ/ UK); checked against the lesson's example words. */
  ipaUk: ipaSymbol.optional(),
  /** More sequences the same lesson teaches with `ipa` (/st/ with /sk/ /sp/): a sequence file only. */
  alsoIpa: z.array(ipaSymbol).min(1).optional(),
  /** The sounds Thai learners put in its place; a minimal pair that swaps the sound must swap it with one of these. */
  contrast: z.array(ipaSymbol).min(1).optional(),
  title: bilingual,
  /** How to make the sound and what Thai learners usually say instead: shown before the drill. */
  tipTh: thai,
  /** Words the items use that have no vocab entry: their IPA (checked like the bank's) and a Thai meaning. */
  glossary: z.record(
    z.string().regex(/^[a-z]+$/, "glossary key must be one lower-case word"),
    z.strictObject({ ipa: z.strictObject({ us: text, uk: text }), th: thai }),
  ).optional(),
  exercises: z.array(phonemeDrillExerciseSchema).min(1),
}).superRefine((d, ctx) => {
  if (d.ipaUk && ipaTokens(d.ipaUk).length !== ipaTokens(d.ipa).length) ctx.addIssue({ code: "custom", path: ["ipaUk"], message: `ipaUk ${d.ipaUk} must have as many phonemes as ipa ${d.ipa} (it is the same sound written for the UK)` });
  const also = d.alsoIpa ?? [];
  if (new Set(also).size !== also.length) ctx.addIssue({ code: "custom", path: ["alsoIpa"], message: "alsoIpa entries must be unique" });
  for (const s of also) {
    if (hasVowel(s) !== hasVowel(d.ipa)) ctx.addIssue({ code: "custom", path: ["alsoIpa"], message: `alsoIpa ${s} is not the same kind as ipa ${d.ipa} (a cluster has no vowel, an ending has one)` });
  }
});
export type PhonemeDrill = z.infer<typeof phonemeDrillSchema>;
export type PhonemeDrillExercise = z.infer<typeof phonemeDrillExerciseSchema>;

export type Exercise = z.infer<typeof exerciseSchema>;
export type ExerciseType = Exercise["type"];
export type ExerciseOf<T extends ExerciseType> = Extract<Exercise, { type: T }>;
/** The `structures` id of an idiom box (a grammar_note that teaches 1-2 idioms, see grammarNoteSchema). */
export const IDIOM_STRUCTURE = "idiom";
export const isIdiomNote = (ex: Exercise): ex is ExerciseOf<"grammar_note"> => ex.type === "grammar_note" && ex.structures.includes(IDIOM_STRUCTURE);
export type Section = z.infer<typeof sectionSchema>;
export type Lesson = z.infer<typeof lessonSchema>;
export type VocabItem = z.infer<typeof vocabItemSchema>;
export type CefrLevel = (typeof CEFR_LEVELS)[number];
export type Topic = (typeof TOPICS)[number];
