// User data model: docs/ARCHITECTURE.md section 4. Change this file, then `make db-generate`.
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  uniqueIndex,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { CheckpointSkillResult } from "@/lib/attempts/contract"; // type-only: erased, the DB layer takes no runtime import from lib/
import { user } from "./auth-schema";

export * from "./auth-schema";

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const tstz = (name: string) => timestamp(name, { withTimezone: true });

// Closed value sets are `text` + CHECK (not pg enums): adding a value later is a one-line
// constraint change instead of ALTER TYPE. The `as const` arrays keep the TS types narrow.
export const ACCENTS = ["us", "uk"] as const;
export const PROGRESS_STATUSES = ["not_started", "in_progress", "done"] as const;
export const SRS_DIRECTIONS = ["en_th", "th_en", "listen_spell", "speak"] as const;
export const SKILLS = ["pronunciation", "listening", "speaking", "reading", "writing", "vocabulary"] as const;
// checkpoint = the first answer a learner ever gives to a checkpoint exercise; checkpoint_retake = every later answer to it
// (a second sitting, or a sitting that was dropped and started again). Which of the two is stored is decided by the server.
export const ATTEMPT_SOURCES = ["lesson", "drill", "retest", "checkpoint", "practice", "checkpoint_retake"] as const;
export const ACTIVITY_SOURCES = ["lesson", "practice", "review", "checkpoint"] as const;
// button = the home page check-in; backfill = a past activity_days date granted by migration (docs/PROGRESS.md)
export const CHECK_IN_SOURCES = ["button", "backfill"] as const;
export type Accent = (typeof ACCENTS)[number];
export type ProgressStatus = (typeof PROGRESS_STATUSES)[number];
export type SrsDirection = (typeof SRS_DIRECTIONS)[number];
export type Skill = (typeof SKILLS)[number];
export type AttemptSource = (typeof ATTEMPT_SOURCES)[number];
export type ActivitySource = (typeof ACTIVITY_SOURCES)[number];
export type CheckInSource = (typeof CHECK_IN_SOURCES)[number];

const inList = (column: unknown, values: readonly string[]) =>
  sql`${column} IN (${sql.raw(values.map((v) => `'${v}'`).join(", "))})`;
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const tags = () => text("tags").array().notNull().default(sql`'{}'::text[]`);

export const profiles = pgTable(
  "profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    displayName: text("display_name"),
    startDate: date("start_date").notNull(),
    currentDay: integer("current_day").notNull().default(1),
    timezone: text("timezone").notNull().default("Asia/Bangkok"),
    accent: text("accent").$type<Accent>().notNull().default("us"),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("profiles_current_day_range", sql`${t.currentDay} BETWEEN 1 AND 365`),
    check("profiles_accent_valid", inList(t.accent, ACCENTS)),
  ],
);

export const progress = pgTable(
  "progress",
  {
    userId: userId(),
    day: integer("day").notNull(),
    status: text("status").$type<ProgressStatus>().notNull().default("not_started"),
    score: doublePrecision("score"),
    startedAt: tstz("started_at"),
    completedAt: tstz("completed_at"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day] }),
    check("progress_day_range", sql`${t.day} BETWEEN 1 AND 365`),
    check("progress_status_valid", inList(t.status, PROGRESS_STATUSES)),
    check("progress_done_has_completed_at", sql`${t.status} <> 'done' OR ${t.completedAt} IS NOT NULL`),
  ],
);

export const attempts = pgTable(
  "attempts",
  {
    // generated on the client so an offline queue can retry without double-writing
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    exerciseId: text("exercise_id").notNull(),
    day: integer("day").notNull(),
    skill: text("skill").$type<Skill>().notNull(),
    exerciseType: text("exercise_type").notNull(),
    correct: boolean("correct").notNull(),
    score: doublePrecision("score"),
    durationMs: integer("duration_ms"),
    // what the exercise practised, e.g. `phoneme:ae`, `vocab:v-cat` (docs/PROGRESS.md section 1)
    tags: tags(),
    source: text("source").$type<AttemptSource>().notNull().default("lesson"),
    sessionId: uuid("session_id"),
    // 1 = first try (counts for scores), 2 = the end-of-lesson retry round
    attemptNo: smallint("attempt_no").notNull().default(1),
    answer: jsonb("answer"),
    createdAt: createdAt(),
  },
  (t) => [
    index("attempts_user_id_created_at_idx").on(t.userId, t.createdAt),
    index("attempts_user_id_exercise_id_idx").on(t.userId, t.exerciseId),
    index("attempts_user_id_skill_created_at_idx").on(t.userId, t.skill, t.createdAt),
    index("attempts_user_id_source_created_at_idx").on(t.userId, t.source, t.createdAt),
    index("attempts_user_id_day_idx").on(t.userId, t.day),
    index("attempts_user_id_session_id_idx").on(t.userId, t.sessionId),
    index("attempts_tags_gin_idx").using("gin", t.tags),
    // One answer per exercise per checkpoint sitting, by construction: a client cannot "fix" an answer by sending a second
    // one for the same session (docs/plans/checkpoint-plan.md 3.4). A new session (a second sitting) is a new key.
    uniqueIndex("attempts_checkpoint_one_answer_idx").on(t.userId, t.sessionId, t.exerciseId).where(sql`${t.source} IN ('checkpoint', 'checkpoint_retake')`),
    // The same for a weakness drill or retest session (docs/PROGRESS.md 3.1): a retest cannot be passed by sending one item 8 times.
    uniqueIndex("attempts_drill_one_answer_idx").on(t.userId, t.sessionId, t.exerciseId).where(sql`${t.source} IN ('drill', 'retest')`),
    check("attempts_day_range", sql`${t.day} BETWEEN 1 AND 365`),
    check("attempts_skill_valid", inList(t.skill, SKILLS)),
    check("attempts_source_valid", inList(t.source, ATTEMPT_SOURCES)),
    check("attempts_duration_nonneg", sql`${t.durationMs} >= 0`),
    check("attempts_attempt_no_range", sql`${t.attemptNo} BETWEEN 1 AND 2`),
  ],
);

// One row per finished sitting of a monthly checkpoint (docs/plans/checkpoint-plan.md 4.2). The score is frozen at
// completion, so editing the exam file later never changes an old result. `passed` is not stored: isCheckpointPass(score).
export const checkpointResults = pgTable(
  "checkpoint_results",
  {
    // the sitting's sessionId, generated on the client, so completing twice cannot write twice
    id: uuid("id").primaryKey(),
    userId: userId(),
    afterDay: integer("after_day").notNull(),
    score: doublePrecision("score").notNull(),
    skills: jsonb("skills").$type<CheckpointSkillResult[]>().notNull(),
    startedAt: tstz("started_at").notNull(),
    completedAt: tstz("completed_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("checkpoint_results_user_after_day_idx").on(t.userId, t.afterDay, t.completedAt),
    check("checkpoint_results_after_day_valid", sql`${t.afterDay} BETWEEN 30 AND 360 AND ${t.afterDay} % 30 = 0`),
    check("checkpoint_results_score_range", sql`${t.score} BETWEEN 0 AND 1`),
    check("checkpoint_results_times", sql`${t.completedAt} >= ${t.startedAt}`),
  ],
);

export const srsCards = pgTable(
  "srs_cards",
  {
    userId: userId(),
    vocabId: text("vocab_id").notNull(),
    direction: text("direction").$type<SrsDirection>().notNull(),
    due: tstz("due").notNull().defaultNow(),
    stability: doublePrecision("stability").notNull().default(0),
    difficulty: doublePrecision("difficulty").notNull().default(0),
    scheduledDays: integer("scheduled_days").notNull().default(0),
    learningSteps: smallint("learning_steps").notNull().default(0),
    elapsedDays: integer("elapsed_days").notNull().default(0),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    // FSRS state: 0 New, 1 Learning, 2 Review, 3 Relearning (the CHECK below keeps it in range)
    state: smallint("state").$type<0 | 1 | 2 | 3>().notNull().default(0),
    lastReview: tstz("last_review"),
    // when the row was created (migration 0004; rows that existed then got the migration time)
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.vocabId, t.direction] }),
    index("srs_cards_user_id_due_idx").on(t.userId, t.due),
    check("srs_cards_reps_nonneg", sql`${t.reps} >= 0`),
    check("srs_cards_lapses_nonneg", sql`${t.lapses} >= 0`),
    check("srs_cards_state_range", sql`${t.state} BETWEEN 0 AND 3`),
    check("srs_cards_scheduled_days_nonneg", sql`${t.scheduledDays} >= 0`),
    check("srs_cards_learning_steps_nonneg", sql`${t.learningSteps} >= 0`),
    check("srs_cards_elapsed_days_nonneg", sql`${t.elapsedDays} >= 0`),
    check("srs_cards_stability_nonneg", sql`${t.stability} >= 0`),
    check("srs_cards_difficulty_nonneg", sql`${t.difficulty} >= 0`),
    check("srs_cards_direction_valid", inList(t.direction, SRS_DIRECTIONS)),
  ],
);

// One row per review, written by the client with its own id (idempotent sync).
export const srsReviews = pgTable(
  "srs_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    vocabId: text("vocab_id").notNull(),
    direction: text("direction").$type<SrsDirection>().notNull(),
    rating: smallint("rating").notNull(),
    reviewedAt: tstz("reviewed_at").notNull(),
    durationMs: integer("duration_ms"),
    stateBefore: jsonb("state_before"),
    stateAfter: jsonb("state_after").notNull(),
    // one review session (the client's id), so "reviewed at least once in this session" is a query; null for older rows
    sessionId: uuid("session_id"),
    createdAt: createdAt(),
  },
  (t) => [
    // a review always belongs to a card of the same user, word and direction (deleting the card deletes its reviews)
    foreignKey({
      name: "srs_reviews_card_fk",
      columns: [t.userId, t.vocabId, t.direction],
      foreignColumns: [srsCards.userId, srsCards.vocabId, srsCards.direction],
    }).onDelete("cascade"),
    index("srs_reviews_user_id_session_id_idx").on(t.userId, t.sessionId),
    index("srs_reviews_user_id_reviewed_at_idx").on(t.userId, t.reviewedAt),
    index("srs_reviews_card_reviewed_at_idx").on(t.userId, t.vocabId, t.direction, t.reviewedAt),
    check("srs_reviews_rating_range", sql`${t.rating} BETWEEN 1 AND 4`),
    check("srs_reviews_duration_nonneg", sql`${t.durationMs} >= 0`),
    check("srs_reviews_direction_valid", inList(t.direction, SRS_DIRECTIONS)),
  ],
);

export const recordings = pgTable(
  "recordings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    exerciseId: text("exercise_id").notNull(),
    day: integer("day"),
    tags: tags(),
    objectKey: text("object_key").notNull(),
    pronScore: jsonb("pron_score"),
    createdAt: createdAt(),
  },
  (t) => [check("recordings_day_range", sql`${t.day} BETWEEN 1 AND 365`)],
);

export const streaks = pgTable(
  "streaks",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    current: integer("current").notNull().default(0),
    longest: integer("longest").notNull().default(0),
    lastActiveDate: date("last_active_date"),
    freezesLeft: integer("freezes_left").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("streaks_current_nonneg", sql`${t.current} >= 0`),
    check("streaks_longest_nonneg", sql`${t.longest} >= 0`),
    check("streaks_freezes_left_nonneg", sql`${t.freezesLeft} >= 0`),
  ],
);

// One row per user and local calendar day with learning activity; the streak is derived from it, so it does not
// depend on the order in which days sync (a late offline day still lands in the right place).
export const activityDays = pgTable(
  "activity_days",
  {
    userId: userId(),
    localDate: date("local_date").notNull(),
    source: text("source").$type<ActivitySource>().notNull().default("lesson"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.localDate] }), check("activity_days_source_valid", inList(t.source, ACTIVITY_SOURCES))],
);

// Rewards (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์"). Points are never stored as a total: lifetime = 5 x done lessons
// (progress) + check-in rows, spent = sum of piece costs. These two tables are the only new ledger rows.

// One row per user and local date the learner checked in. Never touches the streak (activity_days is separate).
export const checkIns = pgTable(
  "check_ins",
  {
    userId: userId(),
    localDate: date("local_date").notNull(),
    // the client's request id (the offline queue may resend it)
    id: uuid("id").notNull().unique(),
    checkedInAt: tstz("checked_in_at").notNull(),
    source: text("source").$type<CheckInSource>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.localDate] }), check("check_ins_source_valid", inList(t.source, CHECK_IN_SOURCES))],
);

// One row per jigsaw piece bought: word picture `picture` (n of content/jigsaw/NNN-<word>.json, 1..999), piece 0..8 of its
// 3x3 board. `cost` is frozen at purchase, so changing the price later never changes what was spent. The column was `week`
// (one picture per course week) until the word pictures; migration 0010 renamed it in place, keeping every row.
export const jigsawPieces = pgTable(
  "jigsaw_pieces",
  {
    userId: userId(),
    picture: smallint("picture").notNull(),
    piece: smallint("piece").notNull(),
    // the client's request id
    id: uuid("id").notNull().unique(),
    cost: smallint("cost").notNull(),
    boughtAt: tstz("bought_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.picture, t.piece] }),
    check("jigsaw_pieces_picture_range", sql`${t.picture} BETWEEN 1 AND 999`),
    check("jigsaw_pieces_piece_range", sql`${t.piece} BETWEEN 0 AND 8`),
    check("jigsaw_pieces_cost_positive", sql`${t.cost} > 0`),
  ],
);

// One row per word picture the learner solved with a right guess (docs/PROGRESS.md section 8). `id` is the guess request id
// (the same id again answers the same right guess); `pieces_open` = how many pieces were open then (fewer = fewer points
// spent). Wrong guesses are never stored.
export const jigsawSolved = pgTable(
  "jigsaw_solved",
  {
    userId: userId(),
    picture: smallint("picture").notNull(),
    id: uuid("id").notNull().unique(),
    piecesOpen: smallint("pieces_open").notNull(),
    solvedAt: tstz("solved_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.picture] }),
    check("jigsaw_solved_picture_range", sql`${t.picture} BETWEEN 1 AND 999`),
    check("jigsaw_solved_pieces_open_range", sql`${t.piecesOpen} BETWEEN 0 AND 9`),
  ],
);

// One row per Claude call, whatever the outcome (docs/plans/ai-plan.md 3.7). NO learner text and NO model output: counts,
// cost and outcome only. `model` = the model that answered (a server-side fallback may differ from the one asked for).
// Money is an integer of micro-USD (src/lib/ai/pricing.ts), never a float. A failure that came with a message (truncated, refused) is priced from its usage; one without costs 0.
// The copies of the value sets are checked against src/lib/ai/port.ts by src/lib/ai/ledger.test.ts.
export const AI_FEATURES = ["writing", "conversation", "eval"] as const;
export const AI_CALL_OUTCOMES = ["ok", "ai_refused", "ai_truncated", "ai_not_configured", "ai_busy", "ai_billing", "ai_timeout", "ai_unavailable", "ai_cap_reached"] as const;
export type AiFeature = (typeof AI_FEATURES)[number];
export type AiCallOutcome = (typeof AI_CALL_OUTCOMES)[number];

export const aiCalls = pgTable(
  "ai_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // NULL = the learner was removed (docs/plans/login-plan.md G): the row stays, so the household's month total (and the
    // AI_MONTHLY_CAP_USD check) is the same after `user-remove`; the owner's settings page counts it as "ผู้เรียนที่ลบแล้ว"
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    feature: text("feature").$type<AiFeature>().notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cacheReadTokens: integer("cache_read_tokens").notNull(),
    cacheWriteTokens: integer("cache_write_tokens").notNull(),
    costMicroUsd: bigint("cost_micro_usd", { mode: "number" }).notNull(),
    outcome: text("outcome").$type<AiCallOutcome>().notNull(),
    createdAt: createdAt(),
    // NULL = in flight: the writing-feedback route inserts the row before the call and fills it in after (the app rate
    // limit, src/lib/ai/rate-limit.ts). Rows written after the fact (recordCall) are finished when created.
    finishedAt: tstz("finished_at"),
  },
  (t) => [
    // one learner's rows (the hourly limit, the learner's own spend)
    index("ai_calls_user_id_created_at_idx").on(t.userId, t.createdAt),
    // "sum of cost this month" for the household (the cap)
    index("ai_calls_created_at_idx").on(t.createdAt),
    check("ai_calls_feature_valid", inList(t.feature, AI_FEATURES)),
    check("ai_calls_outcome_valid", inList(t.outcome, AI_CALL_OUTCOMES)),
    check("ai_calls_model_not_empty", sql`${t.model} <> ''`),
    check("ai_calls_tokens_nonneg", sql`${t.inputTokens} >= 0 AND ${t.outputTokens} >= 0 AND ${t.cacheReadTokens} >= 0 AND ${t.cacheWriteTokens} >= 0`),
    check("ai_calls_cost_nonneg", sql`${t.costMicroUsd} >= 0`),
  ],
);

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: userId(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: createdAt(),
});

export const reminderSettings = pgTable("reminder_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  remindAt: time("remind_at").notNull().default("20:00"),
  types: text("types").array().notNull().default(sql`'{}'::text[]`),
  updatedAt: updatedAt(),
});
