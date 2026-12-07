import { sourcesWith } from "./sources";
import type { AttemptSourceLike } from "./types";

// Every threshold from docs/PROGRESS.md in one place. Tune here only.

export const DAY_MS = 86_400_000;

// 2. Known words
export const REMEMBERED_STABILITY_DAYS = 7;
export const KNOWN_STABILITY_DAYS = 21;
/** FSRS ratings 2 (Hard), 3 (Good), 4 (Easy) count as recalled; 1 (Again) is a miss. */
export const MIN_CORRECT_RATING = 2;
export const RETENTION_WINDOW_DAYS = 30;
/** ts-fsrs State: reviews of cards in Review (2) or Relearning (3) count towards retention. */
export const MIN_GRADUATED_STATE = 2;
export const OFTEN_FORGOTTEN_LAPSES = 3;
export const OXFORD_3000_SIZE = 3000;

// 3. Weak points
export const WEAKNESS_WINDOW_DAYS = 14;
export const WEIGHT_HALF_LIFE_DAYS = 7;
export const MIN_ATTEMPTS = 5;
export const WEAK_ERROR_RATE = 0.3;
export const RECOVERED_ERROR_RATE = 0.15;
export const TOP_WEAKNESSES_PER_ANGLE = 5;
/** Attempt sources that count as evidence of a weakness. drill/retest are excluded (3.1). */
export const DETECTION_SOURCES: readonly AttemptSourceLike[] = sourcesWith("detection");

// 3.1 Drills
export const RETEST_PASS_RATE = 0.8;
export const RETEST_PASSES_TO_FIX = 2;
export const MAX_DRILLS_PER_DAY = 2;
/** A drill (บทฝึก) has 8 to 12 items, easy to hard. */
export const DRILL_MIN_ITEMS = 8;
export const DRILL_MAX_ITEMS = 12;
/** A retest (บททดสอบ) has exactly this many graded items, none of them in today's drills of the same weakness. */
export const RETEST_ITEMS = 8;
/** A retest session can pass only when every item was answered and graded (owner's decision 2026-12-06: 5 right answers and then leaving is not a pass). */
export const MIN_RETEST_GRADED_ATTEMPTS = RETEST_ITEMS;
/** A skill drill mixes that skill's exercises from the learner's last 14 finished lesson days. */
export const SKILL_DRILL_LESSON_DAYS = 14;
/** A vocab drill uses the weak word plus the learner's other weak and often forgotten words, at most this many. */
export const VOCAB_DRILL_MAX_WORDS = 12;
/** Words per generated vocab_match item (at most). */
export const VOCAB_MATCH_SIZE = 4;
/**
 * A sound drill file (content/drills/phoneme-<code>.json) needs at least 24 items, at least 16 of them graded. Round 0 needs 8
 * graded items for the retest and 8 items for the drill (graded ones only while 8 stay for the retest): 16 items with 8 graded
 * would do. 16 graded means the retest draws its 8 from at least 16, so it changes from day to day (seeded) instead of being
 * the same 8 items every day. It guarantees ONE round a day: a round uses up to 12 + 8 = 20 items, so a second round is
 * guaranteed only from 36 items with 28 graded (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง").
 */
export const PHONEME_DRILL_MIN_ITEMS = 24;
export const PHONEME_DRILL_MIN_GRADED = 16;
/** Answer balance of a sound drill file (rule phoneme-drill): the share of answers that are the word WITH the sound. */
export const PHONEME_DRILL_ANSWER_BAND: readonly [number, number] = [0.35, 0.65];
/** The listen balance rules apply from this many items. */
export const PHONEME_DRILL_BALANCE_MIN_ITEMS = 4;
/** No listen_choose answer index may hold more than this share (the player does not shuffle choices). */
export const PHONEME_DRILL_MAX_SAME_INDEX = 0.5;
/**
 * Sound drill files with `ipaUk` (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง"): the UK symbol is checked against the lesson's example
 * words with a vocab entry: at least this many must be checkable, and this share of them must agree (a clear majority, so one
 * added example word cannot flip a file).
 */
export const PHONEME_DRILL_IPAUK_MIN_WORDS = 2;
export const PHONEME_DRILL_IPAUK_MAJORITY = 2 / 3;
/**
 * Rule phoneme-drill-hard-finals (sequence files): pairs that hang on a weak final consonant as a phone's voice says the word.
 * B = a final voiceless t/k dropped after n, ŋ, s (when - went); C = a final d after l dropped, a final t/d swap, an l after an
 * r-vowel or /oʊ/ dropped (hole - hold, send - sent, word - world). A retest of 8 needs 7 right, so the NUMBER of such graded
 * items per file is limited; ld may keep 4 C items because the dropped final d is that file's core error.
 */
export const PHONEME_DRILL_HARD_B_MAX = 4;
export const PHONEME_DRILL_HARD_C_MAX = 2;
export const PHONEME_DRILL_HARD_C_MAX_BY_CODE: Readonly<Record<string, number>> = { ld: 4 };
/** Rule phoneme-drill-instruction: "warning" while files written before the rule still break it, then "error". */
export const PHONEME_DRILL_INSTRUCTION_SEVERITY: "error" | "warning" = "warning";
/** Highest round number a drill or retest may name (rounds start at 0 each local day). */
export const MAX_DRILL_ROUND = 50;

// 4. CEFR
export const CHECKPOINT_PASS_SCORE = 0.7;
/** A sitting that was left open can be resumed this long after its first answer (docs/plans/checkpoint-plan.md D8). */
export const CHECKPOINT_RESUME_HOURS = 24;
/**
 * Lowest to highest. B1 is the top: the course teaches ~2,040 words, so B2 is never shown (owner, 2026-12-03).
 * A2+ = 80% of ~1,553 words taught by day 270; B1 = 80% of ~2,040 taught by day 365 (docs/PROGRESS.md section 4).
 */
export const CEFR_REQUIREMENTS = [
  { level: "A1", checkpointDay: 60, minKnownWords: 310 },
  { level: "A2", checkpointDay: 150, minKnownWords: 710 },
  { level: "A2+", checkpointDay: 270, minKnownWords: 1240 },
  { level: "B1", checkpointDay: 360, minKnownWords: 1630 },
] as const;

// 5. Pace
export const COURSE_DAYS = 365;
export const PACE_WINDOW_DAYS = 14;
export const SLIGHTLY_BEHIND_MAX_DAYS = 3;
export const DEFAULT_TIME_ZONE = "Asia/Bangkok";

// 5.1 History charts on /progress (docs/PROGRESS.md section 5.1)
/** The active-day grid: this many Monday-to-Sunday weeks, ending with the current one. */
export const ACTIVITY_GRID_WEEKS = 8;
/** The weekly lesson score and the cumulative words: this many weeks, ending with the current one. */
export const HISTORY_WEEKS = 12;
