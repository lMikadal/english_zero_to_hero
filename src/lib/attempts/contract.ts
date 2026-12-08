// The attempts API contract shared by the server (route handlers) and the client (offline queue, player).
// Client-safe: must not import node:*, src/db or the content loader. Shapes are documented in
import type { LessonPlan } from "@/lib/progress/lesson-plan";
// docs/ARCHITECTURE.md section 5.1.
import { z } from "zod";
import type { Grade } from "@/lib/answers/grade";
import { MAX_ROLEPLAY_REPLY_CHARS, ROLEPLAY_MAX_GOALS, ROLEPLAY_MAX_TURNS } from "@/lib/answers/roleplay";
import { MAX_SENTENCE_CHARS } from "@/lib/answers/sentence-check";
import { isCheckpointDay } from "@/lib/content/checkpoint-schema";
import { CHECKLIST_MAX, EXERCISE_ID_PATTERN, PHONEME_DRILL_ID_PATTERN } from "@/lib/content/schema";
import { GENERATED_ID_PATTERN } from "@/lib/drills/generated";
import { MAX_DRILL_ROUND } from "@/lib/progress/config";

/** Kept equal to `AttemptSource` in src/db/schema.ts by a type test (contract.test.ts). */
export const ATTEMPT_SOURCES = ["lesson", "drill", "retest", "checkpoint", "practice", "checkpoint_retake"] as const;

export const API = {
  attempts: "/api/attempts",
  completeLesson: "/api/lessons/complete",
  completePractice: "/api/practice/complete",
  completeCheckpoint: "/api/checkpoints/complete",
} as const;

// a lesson or checkpoint exercise, a vocab drill item generated from the word bank, or a sound drill item (content/drills/);
// the last two are drill and retest only: the handler checks
const exerciseId = z.string().max(400).refine((s) => EXERCISE_ID_PATTERN.test(s) || GENERATED_ID_PATTERN.test(s) || PHONEME_DRILL_ID_PATTERN.test(s), "unknown exercise id format");
const index = z.number().int().min(0).max(1000);

// Postgres jsonb refuses U+0000 and unpaired surrogates (22P05); one such item must be `invalid`, not a 500.
const UNSTORABLE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const storable = (max: number) => z.string().max(max).refine((s) => !UNSTORABLE.test(s), "contains a character that cannot be stored");

/** ISO 8601 with `Z` or a numeric offset. Years outside 1900..2100 are invalid (Postgres limits, absurd clocks); the server clamps the rest. */
export const isoTimestamp = z.iso.datetime({ offset: true }).refine((s) => {
  const year = new Date(s).getUTCFullYear();
  return year >= 1900 && year <= 2100;
}, "timestamp out of range");

/**
 * The learner's ticks on a challenge task's checklist (free_write `text`, speak_answer `self`): one boolean per item of the
 * exercise's `checklist`, in order. Optional (items without a list and older clients send none); that the count matches the
 * lesson is the grader's job. Never scored.
 */
const checklistTicks = z.array(z.boolean()).min(1).max(CHECKLIST_MAX).optional();

export const attemptAnswerSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("choice"), selected: index }),
  z.strictObject({ kind: z.literal("choices"), selected: z.array(index).max(100) }),
  z.strictObject({ kind: z.literal("pairs"), selected: z.array(z.enum(["a", "b"])).max(100) }),
  z.strictObject({ kind: z.literal("text"), text: storable(5000), checklist: checklistTicks }),
  z.strictObject({ kind: z.literal("texts"), texts: z.array(storable(1000)).max(100) }),
  z.strictObject({
    kind: z.literal("match"),
    pairs: z.record(storable(100), storable(100)).refine((o) => Object.keys(o).length <= 20, "too many pairs"),
  }),
  // `text`: the sentence the learner typed and then rated (use_in_sentence), kept so it can be graded again later. Optional:
  // the speaking types and older clients send none. It is untrusted learner text: stored as data, capped, never executed.
  // The cap is the same NUMBER as the device's but not the same unit: the textarea's maxLength and checkSentence count UTF-16
  // units (an emoji is 2), zod's .max counts code points (an emoji is 1). So this contract is the looser of the two: a text
  // the device accepted is never refused here for its length; checkSentence on the server is what holds the 500-unit limit.
  z.strictObject({ kind: z.literal("self"), rating: z.enum(["ok", "unsure"]), recordingId: z.uuid().optional(), text: storable(MAX_SENTENCE_CHARS).optional(), checklist: checklistTicks }),
  // roleplay: ONE answer for the whole scripted conversation, never one per turn. `turns[i]` = how the learner answered turn i
  // (aloud, or typed with the text); `goals[i]` = the learner's own tick for goal i. The contract only bounds the shape; that the
  // counts match the lesson is the grader's job (gradeExercise, on the device and on the server). Typed text is untrusted
  // learner text: stored as data, capped (code points here, UTF-16 units on the device: this is the looser), never executed.
  z.strictObject({
    kind: z.literal("roleplay"),
    turns: z.array(z.discriminatedUnion("mode", [
      z.strictObject({ mode: z.literal("spoken") }),
      z.strictObject({ mode: z.literal("typed"), text: storable(MAX_ROLEPLAY_REPLY_CHARS).min(1) }),
    ])).min(1).max(ROLEPLAY_MAX_TURNS),
    goals: z.array(z.boolean()).min(1).max(ROLEPLAY_MAX_GOALS),
  }),
]);
export type AttemptAnswer = z.infer<typeof attemptAnswerSchema>;

/**
 * Which drill or retest an answer belongs to (docs/PROGRESS.md 3.1): the weakness tag (`weaknessTag()`), the learner's local
 * date the set was built for, and the round of that day. Required with source drill/retest, refused with any other source.
 * The server rebuilds that set and stores the answer only when the exercise is part of it.
 */
export const drillMetaSchema = z.strictObject({
  weakness: z.string().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  round: z.number().int().min(0).max(MAX_DRILL_ROUND),
});
export type DrillMeta = z.infer<typeof drillMetaSchema>;

export const attemptInputSchema = z.strictObject({
  id: z.uuid(),
  exerciseId,
  sessionId: z.uuid(),
  source: z.enum(ATTEMPT_SOURCES).default("lesson"),
  /** 1 = first try (counts for scores); 2 = the end-of-lesson retry round. */
  attemptNo: z.union([z.literal(1), z.literal(2)]).default(1),
  answer: attemptAnswerSchema,
  durationMs: z.number().int().min(0).max(3_600_000).optional(),
  createdAt: isoTimestamp,
  drill: drillMetaSchema.optional(),
});
/** An item as sent: defaults are filled in. */
export type AttemptInput = z.infer<typeof attemptInputSchema>;

/** What a client sends. Build items with `source` and `attemptNo` set explicitly (AttemptInput is the parsed type). */
export type PostAttemptsRequest = { attempts: AttemptInput[] };

/** Longest `durationMs` the contract accepts; clients clamp to this before sending. */
export const MAX_DURATION_MS = 3_600_000;

/**
 * Clients measure duration with a monotonic clock (performance.now()) and clamp it with this before sending, so a
 * phone left overnight or a clock change never makes an item invalid.
 */
export function clampDurationMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.min(MAX_DURATION_MS, Math.max(0, Math.round(ms)));
}

/** Only the envelope is checked as a whole (400 if it fails); every item is validated separately. */
export const attemptBatchEnvelopeSchema = z.object({ attempts: z.array(z.unknown()).min(1).max(50) });

export type ParsedAttemptItem =
  | { ok: true; id: string; attempt: AttemptInput }
  /** `id` is the item's id when it is a readable uuid, else null. */
  | { ok: false; id: string | null };
export type ParsedAttemptBatch = { ok: true; items: ParsedAttemptItem[] } | { ok: false };

/**
 * Splits a request body into one entry per item, in order. One bad item (a 2 hour duration, a long paste, a shape
 * from an older build) becomes `{ ok: false }` and is answered `rejected` / `invalid`; it never rejects the batch.
 * `{ ok: false }` for the whole body means 400 (bad envelope; unparseable JSON is also a 400, decided by the caller).
 */
export function parseAttemptBatch(body: unknown): ParsedAttemptBatch {
  const env = attemptBatchEnvelopeSchema.safeParse(body);
  if (!env.success) return { ok: false };
  const idOf = z.uuid();
  return {
    ok: true,
    items: env.data.attempts.map((raw): ParsedAttemptItem => {
      const r = attemptInputSchema.safeParse(raw);
      if (r.success) return { ok: true, id: r.data.id, attempt: r.data };
      const id = raw && typeof raw === "object" ? idOf.safeParse((raw as { id?: unknown }).id) : undefined;
      return { ok: false, id: id?.success ? id.data : null };
    }),
  };
}

/**
 * Drill and retest answers (docs/PROGRESS.md 3.1): `not_in_session` = the exercise is not part of the set the server builds for
 * its weakness, date and round; `weakness_closed` = that weakness was not weak when that day began, or it is fixed;
 * `wrong_round` = the round is not that day's round. `already_answered` also covers a second answer to one exercise in one
 * drill or retest session.
 */
export type RejectedReason =
  | "unknown_exercise" | "kind_mismatch" | "unsupported" | "locked_day" | "not_finished" | "invalid" | "already_answered" | "not_in_session"
  | "weakness_closed" | "wrong_round";
export type AttemptResult =
  | ({ id: string; status: "created" } & Grade)
  | ({ id: string; status: "duplicate" } & Partial<Grade>)
  // a checkpoint exercise (`c…`): the answer is stored, nothing about right or wrong goes back during the test (D5), so the
  // client cannot learn which answer to "fix"
  | { id: string; status: "created" | "duplicate" }
  | { id: string | null; status: "rejected"; reason: RejectedReason };
export type PostAttemptsResponse = { results: AttemptResult[] };

export const completeLessonRequestSchema = z.strictObject({
  day: z.number().int().min(1).max(365),
  sessionId: z.uuid(),
  completedAt: isoTimestamp,
});
export type CompleteLessonRequest = z.infer<typeof completeLessonRequestSchema>;
/**
 * The short summary the completion screen shows after a lesson. `wordsLearned` is the number the home page calls
 * "คำที่เรียนแล้ว" (words with a review card = the distinct words of the finished lessons); `plan` is docs/PROGRESS.md
 * section 5 for this learner, or null when it cannot be computed.
 */
export type LessonSummary = { wordsLearned: number; plan: LessonPlan | null };
export type CompleteLessonResponse = {
  progress: { day: number; status: "done"; score: number | null; completedAt: string };
  streak: { current: number; longest: number };
  currentDay: number;
  /** A: the checkpoint that now blocks day A+1 (the learner must sit it before the next lesson), else null. */
  pendingCheckpoint: number | null;
  /** Only in the answer to the FIRST completion of the day. An answer without it (a finished day completed again, an older server) is still a valid completion; the screen then shows no summary. */
  summary?: LessonSummary;
};

/** crypto.randomUUID does not exist over plain http (tailnet IP), so fall back to getRandomValues. */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Section skills a replay can pick (same values as SKILLS in src/lib/content/schema.ts; a type test keeps them equal). */
export const REPLAY_SKILLS = ["pronunciation", "listening", "speaking", "reading", "writing"] as const;
export type ReplaySkill = (typeof REPLAY_SKILLS)[number];

/** The highest `n` of a practice set ("ฝึกอีกชุด" on the same day): the page and the request refuse anything above it. */
export const PRACTICE_SET_MAX_N = 99;

export const completePracticeRequestSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("replay"),
    day: z.number().int().min(1).max(365),
    skill: z.enum(REPLAY_SKILLS).nullable(), // null = the whole lesson
    sessionId: z.uuid(),
    completedAt: isoTimestamp,
  }),
  // a practice set (เลือกฝึกเอง): up to 10 exercises of one skill from the finished lessons, the n-th set of the learner's
  // local `date` (src/lib/practice/set.ts). The server rebuilds the same set from these three values.
  z.strictObject({
    kind: z.literal("set"),
    skill: z.enum(REPLAY_SKILLS),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    n: z.number().int().min(1).max(PRACTICE_SET_MAX_N),
    sessionId: z.uuid(),
    completedAt: isoTimestamp,
  }),
]);
export type CompletePracticeRequest = z.infer<typeof completePracticeRequestSchema>;
export type CompletePracticeResponse = {
  /** `day` is null for a practice set (its exercises come from several days); `lessonScore` is then null too. */
  session: { sessionId: string; day: number | null; skill: ReplaySkill | null; score: number | null; graded: number };
  /** The stored `progress.score` of the lesson (read only), for display. */
  lessonScore: number | null;
  streak: { current: number; longest: number };
  countedForStreak: boolean;
};

export const completeCheckpointRequestSchema = z.strictObject({
  afterDay: z.number().int().refine(isCheckpointDay, "afterDay must be 30, 60, ... 360"),
  sessionId: z.uuid(),
  completedAt: isoTimestamp,
});
export type CompleteCheckpointRequest = z.infer<typeof completeCheckpointRequestSchema>;
/**
 * The `error` of a 400 or 409 from POST /api/checkpoints/complete. `retake_tomorrow` (409): another sitting of this checkpoint
 * was stored today (learner's time zone), so a new sitting can only be completed from tomorrow (D4); `not_completable` (409): no
 * file, day not done, no answers in this sitting, or the session id belongs to something else.
 */
export type CompleteCheckpointError = "invalid_body" | "not_completable" | "retake_tomorrow";

/** One skill of a finished sitting; frozen in `checkpoint_results.skills`. */
export type CheckpointSkillResult = {
  skill: ReplaySkill;
  /** Share of the total, 0..100; 0 = shown but not scored. */
  weight: number;
  /** 0..1; null when weight is 0. */
  score: number | null;
  /** Exercises of the section with a stored answer. */
  answered: number;
  total: number;
  /** For a weight 0 section: how many exercises the learner rated "ok"; null otherwise. */
  selfOk: number | null;
};
export type CompleteCheckpointResponse = {
  result: {
    sessionId: string;
    afterDay: number;
    score: number;
    passed: boolean;
    skills: CheckpointSkillResult[];
    completedAt: string;
    /** 1 for the first finished sitting of this checkpoint, 2 for the second ... (this sitting included). */
    sitting: number;
    /** The best score over all finished sittings of this checkpoint. */
    best: number;
  };
  streak: { current: number; longest: number };
  /** Day A+1 when it has a lesson file and can be played now, else null. */
  nextDay: number | null;
};
