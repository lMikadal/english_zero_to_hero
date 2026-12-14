// Shared fixtures for the server integration tests (not a test file itself).
import { randomUUID } from "node:crypto";
import { sql as dsql } from "drizzle-orm";
import type { Db } from "@/db/types";
import type { AttemptAnswer, AttemptInput } from "@/lib/attempts/contract";
import { checkpointFixture } from "@/lib/answers/test-content";
import type { Checkpoint } from "@/lib/content/checkpoint-schema";
import { getLesson, getTaughtWords } from "@/lib/content/repo";
import type { ReviewInput } from "@/lib/srs/contract";
import {
  activityDays,
  aiCalls,
  attempts,
  checkIns,
  checkpointResults,
  jigsawPieces,
  jigsawSolved,
  progress,
  pushSubscriptions,
  recordings,
  reminderSettings,
  streaks,
  user,
} from "@/db/schema";
import { setLoginName, setOwnerAccount, setPassword } from "@/lib/auth/accounts";
import { createSession } from "@/lib/auth/session";
import { ensureLocalUser, ensureProfile } from "./local-user";
import type { PictureSource } from "./rewards-handler";

/** A content source with no lessons and no words: pass it as `content` to get "this day has no lesson file" without
 * depending on which files exist in content/ (that folder grows to 365 days, so no day number is safe to call missing). */
export const NO_LESSONS = { getLesson: () => null, getVocab: () => null } as const;

/** Word pictures 1 (cat) and 2 (dog, also "dogs") from day 1, picture 3 (fish) from day 3: the rewards tests never read
 * the real content/jigsaw/. */
export const TEST_PICTURES: PictureSource = {
  list: () => [
    { n: 1, word: "cat", meaningTh: "แมว", fromDay: 1 },
    { n: 2, word: "dog", accept: ["dogs"], meaningTh: "หมา", fromDay: 1 },
    { n: 3, word: "fish", meaningTh: "ปลา", fromDay: 3 },
  ],
};

export const NOW = new Date("2026-11-25T10:00:00.000Z");
export const SESSION = "11111111-1111-4111-8111-111111111111";

/** Creates the local user and sets `profiles.current_day`; returns the user id. */
export async function seedLocal(db: Db, currentDay = 1, now = NOW): Promise<string> {
  const userId = await ensureLocalUser(db, now);
  await db.execute(dsql`UPDATE profiles SET current_day = ${currentDay} WHERE user_id = ${userId}`);
  return userId;
}

/** A throwaway password for the test database only. */
export const TEST_PASSWORD = "throwaway-test-pass-7714";

/**
 * Signs a learner in the way the app does (a user row with a name and a password, then a session) and returns the session
 * token for the ezh_session cookie. profile: false leaves the profile row out (a learner before their first request).
 */
export async function testSession(
  db: Db,
  opts: { userId?: string; name?: string; owner?: boolean; profile?: boolean; now?: Date } = {},
): Promise<string> {
  const { userId = "local", name = "Pim", owner = true, profile = true, now = new Date() } = opts;
  await db.insert(user).values({ id: userId, name: "Learner", email: userId === "local" ? "local@local.invalid" : null }).onConflictDoNothing();
  if (profile) await ensureProfile(db, userId, now);
  if (owner) await setOwnerAccount(db, userId, name, TEST_PASSWORD, now);
  else {
    await setLoginName(db, userId, name);
    await setPassword(db, userId, TEST_PASSWORD, now);
  }
  return (await createSession(db, userId, now)).token;
}

/**
 * At least one row in EVERY table that holds a learner's data (besides `user`, `user_password`, `sessions`), written directly:
 * the user-remove tests (src/lib/auth/learners.int.test.ts) delete a learner and check that each table loses that learner's
 * rows and keeps everyone else's. A new table with a user_id fails the "covers every table" test there until it is added here.
 */
export async function seedEveryLearnerTable(db: Db, userId: string, now = NOW): Promise<void> {
  const day = "2026-11-25";
  await ensureProfile(db, userId, now);
  await db.insert(progress).values({ userId, day: 1, status: "done", score: 0.9, startedAt: now, completedAt: now });
  await db.insert(attempts).values([
    { userId, exerciseId: "d001-listen-01", day: 1, skill: "listening", exerciseType: "listen_choose", correct: true, createdAt: now },
    { userId, exerciseId: "d001-write-01", day: 1, skill: "writing", exerciseType: "arrange", correct: false, createdAt: now },
  ]);
  await db.insert(checkpointResults).values({ id: randomUUID(), userId, afterDay: 30, score: 0.5, skills: [], startedAt: now, completedAt: now });
  // the review tables are imported only by src/db/queries/srs.ts (ESLint): plain SQL here
  await db.execute(dsql`INSERT INTO srs_cards (user_id, vocab_id, direction) VALUES (${userId}, 'v-cat', 'en_th')`);
  await db.execute(dsql`INSERT INTO srs_reviews (user_id, vocab_id, direction, rating, reviewed_at, state_after) VALUES (${userId}, 'v-cat', 'en_th', 3, ${now.toISOString()}::timestamptz, '{}'::jsonb)`);
  await db.insert(recordings).values({ userId, exerciseId: "d001-speak-01", objectKey: `test/${userId}` });
  await db.insert(streaks).values({ userId, current: 1, longest: 1, lastActiveDate: day });
  await db.insert(activityDays).values({ userId, localDate: day });
  await db.insert(checkIns).values({ userId, localDate: day, id: randomUUID(), checkedInAt: now, source: "button" });
  await db.insert(jigsawPieces).values({ userId, picture: 1, piece: 0, id: randomUUID(), cost: 5, boughtAt: now });
  await db.insert(jigsawSolved).values({ userId, picture: 1, id: randomUUID(), piecesOpen: 1, solvedAt: now });
  await db.insert(aiCalls).values({ userId, feature: "writing", model: "test-model", inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, costMicroUsd: 10, outcome: "ok", createdAt: now, finishedAt: now });
  await db.insert(pushSubscriptions).values({ userId, endpoint: `https://push.invalid/${userId}`, p256dh: "test", auth: "test" });
  await db.insert(reminderSettings).values({ userId });
}

export function attemptItem(exerciseId: string, answer: AttemptAnswer, over: Partial<AttemptInput> = {}): AttemptInput {
  return {
    id: randomUUID(),
    exerciseId,
    sessionId: SESSION,
    source: "lesson",
    attemptNo: 1,
    answer,
    createdAt: new Date(NOW.getTime() - 60_000).toISOString(),
    ...over,
  };
}

// Right and wrong answers for real day 1-3 exercises (content/lessons/day-00{1..3}.json).
export const ANSWERS = {
  listenChooseRight: { kind: "choice", selected: 0 } as AttemptAnswer, // d001-listen-01
  listenChooseWrong: { kind: "choice", selected: 1 } as AttemptAnswer,
  arrangeRight: { kind: "text", text: "My name is Sam" } as AttemptAnswer, // d001-write-01
  dictationRight: { kind: "text", text: "Nice to meet you" } as AttemptAnswer, // d001-listen-02
  minimalPairRight: { kind: "pairs", selected: ["a", "b", "a"] } as AttemptAnswer, // d001-pron-02
  minimalPairOneWrong: { kind: "pairs", selected: ["b", "b", "a"] } as AttemptAnswer,
  selfOk: { kind: "self", rating: "ok" } as AttemptAnswer, // d001-speak-01 / d001-pron-03
  selfUnsure: { kind: "self", rating: "unsure" } as AttemptAnswer,
};

/** Finishes `day` the normal way (lesson attempts + completion), the precondition of every practice test. */
export async function finishDay(db: Db, userId: string, day: number, now = NOW): Promise<void> {
  const { handleCompleteLesson } = await import("./complete-handler");
  const r = await handleCompleteLesson({ day, sessionId: SESSION, completedAt: now.toISOString() }, { db, userId, now });
  if (r.status !== 200) throw new Error(`could not finish day ${day}: ${JSON.stringify(r.body)}`);
}

export const PRACTICE_SESSION = "22222222-2222-4222-8222-222222222222";

export const REVIEW_SESSION = "33333333-3333-4333-8333-333333333333";

/** A review request item (docs/plans/vocab-review-plan.md 5.1) with a fresh id; `reviewedAt` defaults to a minute before `at`. */
export function reviewItem(
  vocabId: string,
  direction: ReviewInput["direction"],
  rating: ReviewInput["rating"],
  at: Date,
  over: Partial<ReviewInput> = {},
): ReviewInput {
  return { id: randomUUID(), sessionId: REVIEW_SESSION, vocabId, direction, rating, reviewedAt: new Date(at.getTime() - 60_000).toISOString(), ...over };
}

// --- monthly checkpoint (docs/plans/checkpoint-plan.md) -------------------------------------------------------------

export const CP_SESSION = "44444444-4444-4444-8444-444444444444";

/** The content seam the checkpoint handlers take: the real lessons, and `checkpointFixture` as the file of day 30 only (or `files`). */
export function checkpointContent(files: Record<number, Checkpoint | null | "throws"> = { 30: checkpointFixture }) {
  return {
    getLesson,
    getTaughtWords,
    getCheckpoint(afterDay: number): Checkpoint | null {
      const f = files[afterDay];
      if (f === "throws") throw new Error("broken checkpoint file");
      return f ?? null;
    },
  };
}

/** A fully right answer for every exercise of `checkpointFixture`. */
export const CP_RIGHT: Record<string, AttemptAnswer> = {
  "c030-pron-01": { kind: "pairs", selected: ["a", "b", "a"] },
  "c030-pron-02": { kind: "pairs", selected: ["b", "a", "a"] },
  "c030-pron-03": { kind: "pairs", selected: ["a", "b"] },
  "c030-listen-01": { kind: "choice", selected: 0 },
  "c030-listen-02": { kind: "text", text: "My dog is big" },
  "c030-listen-03": { kind: "text", text: "Please come, Ben" },
  "c030-speak-01": { kind: "self", rating: "ok" },
  "c030-speak-02": { kind: "self", rating: "ok" },
  "c030-speak-03": { kind: "self", rating: "unsure" },
  "c030-read-01": { kind: "choices", selected: [0] },
  "c030-read-02": { kind: "choices", selected: [0] },
  "c030-read-03": { kind: "choices", selected: [0] },
  "c030-write-01": { kind: "text", text: "My dog is big" },
  "c030-write-02": { kind: "texts", texts: ["am"] },
  "c030-write-03": { kind: "text", text: "This is my friend" },
  "c030-vocab-01": { kind: "match", pairs: { "v-dog": "v-dog", "v-cat": "v-cat", "v-cup": "v-cup", "v-bus": "v-bus", "v-box": "v-box" } },
};
/** An answer of the right kind that is wrong (score 0) for the exercises that are graded. */
export const CP_WRONG: Record<string, AttemptAnswer> = {
  "c030-pron-01": { kind: "pairs", selected: ["b", "a", "b"] },
  "c030-pron-02": { kind: "pairs", selected: ["a", "b", "b"] },
  "c030-pron-03": { kind: "pairs", selected: ["b", "a"] },
  "c030-listen-01": { kind: "choice", selected: 1 },
  "c030-listen-02": { kind: "text", text: "nope" },
  "c030-listen-03": { kind: "text", text: "nope" },
  "c030-read-01": { kind: "choices", selected: [1] },
  "c030-read-02": { kind: "choices", selected: [1] },
  "c030-read-03": { kind: "choices", selected: [1] },
  "c030-write-01": { kind: "text", text: "dog my" },
  "c030-write-02": { kind: "texts", texts: ["is"] },
  "c030-write-03": { kind: "text", text: "nope" },
  "c030-vocab-01": { kind: "match", pairs: { "v-dog": "v-cat", "v-cat": "v-dog", "v-cup": "v-bus", "v-bus": "v-cup", "v-box": "v-dog" } },
};

/** An attempt of the checkpoint sitting `session` (source checkpoint, attempt 1), one minute before NOW unless `createdAt` is given. */
export function cpItem(exerciseId: string, answer: AttemptAnswer, over: Partial<AttemptInput> = {}): AttemptInput {
  return attemptItem(exerciseId, answer, { source: "checkpoint", sessionId: CP_SESSION, ...over });
}
