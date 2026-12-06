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
/** A retest session needs at least this many graded (score not null) attempts to be able to pass. */
export const MIN_RETEST_GRADED_ATTEMPTS = 5;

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
