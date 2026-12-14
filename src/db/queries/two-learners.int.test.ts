// @vitest-environment node
// Two learners on one database (docs/plans/login-plan.md PR 6, M4): nothing one learner writes is ever in what the other
// reads. Every read function that takes a learner id is called for:
//   A  the owner, with rows in every table (seedEveryLearnerTable) and answers in a known session
//   B  a learner added later (empty at first), asked with A's ids and sessions where the function takes one
//   C  another empty learner
// 1) While B is empty, every read of B equals the same read of C (the ids swapped): none of A's rows reach B, also when B
//    asks for A's attempt, review, checkpoint result or session by id. It also proves every loader works for a learner
//    with no data at all (home, review, practice, progress, rewards, words, weak points, checkpoints).
// 2) Then B learns through the real handlers (answers, a finished lesson, a check-in, a review, rewards rows): every read of
//    A is what it was before.
// The coverage test fails when a new exported function in src/db/queries/ takes a userId and is in neither list below.
// The static check that every statement names the learner: learner-filter.test.ts.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { jigsawPieces, jigsawSolved, recordings, srsCards, srsReviews, user } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { Db } from "@/db/types";
import { getBonusOverview } from "@/lib/bonus/server";
import { getCheckpoint } from "@/lib/content/repo";
import { ensureProfile } from "@/lib/server/local-user";
import { getPictureView } from "@/lib/server/jigsaw-view";
import { getWeakPointsPage, getWeakPointsSummary, loadLearnerDrillData } from "@/lib/server/drill-session";
import { getPracticeSetOverview } from "@/lib/server/practice-set";
import { handlePostAttempts } from "@/lib/server/attempts-handler";
import { handleCheckIn } from "@/lib/server/rewards-handler";
import { ANSWERS, attemptItem, finishDay, NOW, REVIEW_SESSION, seedEveryLearnerTable, seedLocal, SESSION, TEST_PICTURES } from "@/lib/server/test-helpers";
import { getReviewSummary, loadReviewQueue } from "@/lib/srs/cards";
import { getWordBank, getWordDetail } from "@/lib/words/server";
import { findStoredGrade, getProfileShared } from "./attempts";
import {
  answeredInSitting,
  checkpointSavedAts,
  findOpenSitting,
  getCheckpointGate,
  getCheckpointOverview,
  getCheckpointResult,
  hasEarlierAnswer,
  listCheckpointResults,
  practisedSince,
  sittingRows,
} from "./checkpoints";
import { getCourseSummary } from "./course-summary";
import { answeredInDrillSession, loadDrillData, storedGrades } from "./drills";
import { getHomeExtras } from "./home-extras";
import { getLearnerHome } from "./home";
import { getDayProgress, getDayStatus, hasSessionActivity, listDoneDays, sessionFirstAttempts } from "./practice";
import { getProgressPage, listActivityDays } from "./progress-page";
import { computeLessonScore, getProfile, getStreak, listProgress } from "./progress";
import { getRewards, isSolved, piecesOf } from "./rewards";
import { countDueAt, countDueCards, countSessionDueReviews, findReview, listAgainReviews, listCards, listLatestReviews, listReviews, lockCard, sessionReviewSpan } from "./srs";

const { sql, db } = connectTestDb();
const B = "b0000000-0000-4000-8000-00000000000b";
const C = "c0000000-0000-4000-8000-00000000000c";
const LATER = new Date(NOW.getTime() + 400 * 86400_000);
const OTHER_ID = "99999999-9999-4999-8999-999999999999";

/** A's ids that B asks for: a read keyed by an id must still be keyed by the learner. */
type Ctx = { attemptIds: string[]; exerciseIds: string[]; cpId: string; reviewId: string };

type Read = (db: Db, userId: string, c: Ctx) => Promise<unknown>;

/** Every read that takes a learner id: src/db/queries/* and the loaders the pages call. */
const READS: Record<string, Read> = {
  // src/db/queries/attempts.ts
  getProfileShared: (d, u) => getProfileShared(d, u),
  findStoredGrade: (d, u, c) => findStoredGrade(d, u, c.attemptIds[0]),
  // src/db/queries/checkpoints.ts
  getCheckpointGate: (d, u) => getCheckpointGate(d, u, { currentDay: 31 }, { getCheckpoint }),
  listCheckpointResults: (d, u) => listCheckpointResults(d, u),
  checkpointSavedAts: (d, u) => checkpointSavedAts(d, u),
  getCheckpointResult: (d, u, c) => getCheckpointResult(d, u, c.cpId),
  sittingRows: (d, u, c) => sittingRows(d, u, 30, SESSION, c.exerciseIds),
  findOpenSitting: (d, u) => findOpenSitting(d, u, 30, NOW),
  hasEarlierAnswer: (d, u, c) => hasEarlierAnswer(d, u, c.exerciseIds[0], OTHER_ID),
  answeredInSitting: (d, u, c) => answeredInSitting(d, u, SESSION, c.exerciseIds[0], OTHER_ID),
  practisedSince: (d, u, c) => practisedSince(d, u, c.exerciseIds, new Date(0)),
  getCheckpointOverview: (d, u) => getCheckpointOverview(d, u, { getCheckpoint }, NOW),
  // src/db/queries/course-summary.ts, home.ts, home-extras.ts
  getCourseSummary: (d, u) => getCourseSummary(d, u, NOW),
  getLearnerHome: (d, u) => getLearnerHome(d, u, NOW),
  getHomeExtras: (d, u) => getHomeExtras(d, u, NOW),
  // src/db/queries/drills.ts
  loadDrillData: (d, u) => loadDrillData(d, u, "Asia/Bangkok"),
  storedGrades: (d, u, c) => storedGrades(d, u, c.attemptIds),
  answeredInDrillSession: (d, u, c) => answeredInDrillSession(d, u, SESSION, c.exerciseIds[0], OTHER_ID),
  // src/db/queries/practice.ts
  listDoneDays: (d, u) => listDoneDays(d, u),
  getDayStatus: (d, u) => getDayStatus(d, u, 1),
  getDayProgress: (d, u) => getDayProgress(d, u, 1),
  sessionFirstAttempts: (d, u, c) => sessionFirstAttempts(d, u, 1, SESSION, c.exerciseIds),
  hasSessionActivity: (d, u, c) => hasSessionActivity(d, u, 1, SESSION, c.exerciseIds),
  // src/db/queries/progress.ts, progress-page.ts
  getProfile: (d, u) => getProfile(d, u),
  getStreak: (d, u) => getStreak(d, u, "2026-11-25"),
  computeLessonScore: (d, u) => computeLessonScore(d, u, 1),
  listProgress: (d, u) => listProgress(d, u),
  listActivityDays: (d, u) => listActivityDays(d, u, "2026-01-01", "2027-12-31"),
  getProgressPage: (d, u) => getProgressPage(d, u, NOW),
  // src/db/queries/rewards.ts
  getRewards: (d, u) => getRewards(d, u, NOW, TEST_PICTURES.list()),
  piecesOf: (d, u) => piecesOf(d, u, 1),
  isSolved: (d, u) => isSolved(d, u, 1),
  // src/db/queries/srs.ts
  listCards: (d, u) => listCards(d, u),
  listAgainReviews: (d, u) => listAgainReviews(d, u, LATER),
  listReviews: (d, u) => listReviews(d, u),
  listLatestReviews: (d, u) => listLatestReviews(d, u),
  lockCard: (d, u) => lockCard(d, u, "v-cat", "en_th"),
  findReview: (d, u, c) => findReview(d, u, c.reviewId),
  sessionReviewSpan: (d, u) => sessionReviewSpan(d, u, REVIEW_SESSION),
  countSessionDueReviews: (d, u) => countSessionDueReviews(d, u, REVIEW_SESSION, LATER),
  countDueAt: (d, u) => countDueAt(d, u, LATER, LATER, ["v-cat", "v-dog"], ["en_th"]),
  countDueCards: (d, u) => countDueCards(d, u, LATER, ["v-cat", "v-dog"], ["en_th"]),
  // the loaders of the pages (src/app/**): home, review, practice, words, weak points, rewards picture
  getReviewSummary: (d, u) => getReviewSummary(d, u, NOW),
  loadReviewQueue: (d, u) => loadReviewQueue(d, u, NOW),
  getWeakPointsSummary: (d, u) => getWeakPointsSummary(d, u, NOW),
  getWeakPointsPage: (d, u) => getWeakPointsPage(d, u, NOW),
  loadLearnerDrillData: (d, u) => loadLearnerDrillData(d, u, NOW, true),
  getBonusOverview: (d, u) => getBonusOverview(d, u),
  getPracticeSetOverview: (d, u) => getPracticeSetOverview(d, u, NOW),
  getWordBank: (d, u) => getWordBank(d, u),
  getWordDetail: (d, u) => getWordDetail(d, u, "v-cat", NOW),
  getPictureView: (d, u) => getPictureView(d, u, 1, NOW),
};

/** Exported functions of src/db/queries/* that take a userId but only WRITE the signed-in learner's own rows (the handlers pass it). */
const WRITES: Record<string, string> = {
  markInProgress: "attempts.ts: progress row of (userId, day)",
  refreshDoneScore: "attempts.ts: progress row of (userId, day)",
  touchStreak: "progress.ts: streak and activity day of userId",
  lockProgress: "progress.ts: SELECT ... FOR UPDATE / insert of (userId, day) before a completion",
  finishProgress: "progress.ts: progress row of (userId, day)",
  advanceCurrentDay: "progress.ts: profile of userId",
  insertMissingCards: "srs.ts: cards of userId",
  insertReview: "srs.ts: a review of userId",
  updateCard: "srs.ts: a card of (userId, word, direction)",
  insertCheckIn: "rewards.ts: a check-in row of userId (the row carries it)",
  insertPiece: "rewards.ts: a piece row of userId (the row carries it)",
  insertSolved: "rewards.ts: a solved row of userId (the row carries it)",
};

/**
 * JSON with Sets and Maps as sorted arrays, and B's id written as C's: B and C must then be identical. `updatedAt` is left
 * out: it is when the row was written (B's and C's profiles were created a few milliseconds apart).
 */
function normal(v: unknown, from?: string, to?: string): string {
  const s = JSON.stringify(v, (k, x) => (k === "updatedAt" ? undefined : x instanceof Set ? [...x].sort() : x instanceof Map ? [...x.entries()].sort() : x));
  return from && to ? (s ?? "undefined").split(from).join(to) : (s ?? "undefined");
}

async function readAll(userId: string, c: Ctx): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [name, read] of Object.entries(READS)) {
    try {
      out[name] = normal(await read(db, userId, c), userId === B ? B : undefined, userId === B ? C : undefined);
    } catch (e) {
      throw new Error(`${name}(${userId}) threw: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return out;
}

let ctx: Ctx;
let aBefore: Record<string, string>;

beforeAll(async () => {
  await cleanDatabase(sql);
  // A: the owner, rows in every table, two answers in SESSION, a review in REVIEW_SESSION, a checkpoint result
  const a = await seedLocal(db, 1, NOW);
  await sql`DELETE FROM profiles WHERE user_id = ${a}`;
  await seedEveryLearnerTable(db, a, NOW);
  await sql`UPDATE profiles SET current_day = 2 WHERE user_id = ${a}`;
  await sql`UPDATE attempts SET session_id = ${SESSION} WHERE user_id = ${a}`;
  // the same two answers once more as a practice round (scored) and as a weak-point drill, in the same session
  await sql`INSERT INTO attempts (user_id, exercise_id, day, skill, exercise_type, correct, score, source, session_id, attempt_no, created_at)
            SELECT user_id, exercise_id, day, skill, exercise_type, correct, 1, s.source, session_id, 1, created_at
            FROM attempts, (VALUES ('practice'), ('drill')) AS s(source) WHERE user_id = ${a}`;
  await sql`UPDATE srs_reviews SET session_id = ${REVIEW_SESSION} WHERE user_id = ${a}`;
  const att = await sql`SELECT id, exercise_id FROM attempts WHERE user_id = ${a} AND source = 'lesson' ORDER BY exercise_id`;
  ctx = {
    attemptIds: att.map((r) => r.id as string),
    exerciseIds: att.map((r) => r.exercise_id as string),
    cpId: (await sql`SELECT id FROM checkpoint_results WHERE user_id = ${a}`)[0].id as string,
    reviewId: (await sql`SELECT id FROM srs_reviews WHERE user_id = ${a}`)[0].id as string,
  };
  // B and C: added learners after their first sign-in (a profile, nothing else)
  for (const [id, name] of [
    [B, "Fon"],
    [C, "Mint"],
  ]) {
    await db.insert(user).values({ id, name, loginName: name, loginKey: name.toLowerCase() });
    await ensureProfile(db, id, NOW);
  }
  // A's reads, twice: the first may create A's due review cards (reconcileCards), the second is the baseline
  await readAll(a, ctx);
  aBefore = await readAll(a, ctx);
}, 120_000);

afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("two learners side by side", () => {
  it("A has data to leak: A's reads are not the empty learner's", async () => {
    const empty = await readAll(C, ctx);
    const differ = Object.keys(READS).filter((k) => aBefore[k] !== empty[k].split(C).join("local"));
    // the reads below are all ones where A's rows would show; if one of them looked empty, the test would prove nothing
    for (const k of ["findStoredGrade", "listCheckpointResults", "getCheckpointResult", "listDoneDays", "getStreak", "listProgress", "getRewards", "listCards", "listReviews", "findReview", "piecesOf", "isSolved", "getProgressPage", "loadDrillData", "storedGrades", "sessionFirstAttempts", "practisedSince", "listActivityDays"]) {
      expect(differ, k).toContain(k);
    }
  });

  it("an empty learner B sees nothing of A, by any read, also when asking for A's ids and sessions (B reads = C reads)", async () => {
    const b = await readAll(B, ctx);
    const c = await readAll(C, ctx);
    for (const k of Object.keys(READS)) expect(b[k], k).toBe(c[k]);
  });

  it("an empty learner's pages load: day 1, no streak, no points, nothing due (the first day of a new learner)", async () => {
    const home = await getLearnerHome(db, B, NOW);
    expect(home).toMatchObject({ currentDay: 1 });
    expect(await getStreak(db, B, "2026-11-25")).toMatchObject({ current: 0 });
    expect(await getRewards(db, B, NOW, TEST_PICTURES.list())).toMatchObject({ balance: 0, lifetime: 0 });
    expect((await loadReviewQueue(db, B, NOW)).items ?? []).toEqual([]);
    expect(await listDoneDays(db, B)).toEqual([]);
  });

  it("B learns through the real handlers; every read of A stays exactly what it was", async () => {
    const posted = await handlePostAttempts(
      { attempts: [attemptItem("d001-listen-01", ANSWERS.listenChooseWrong), attemptItem("d001-write-01", ANSWERS.arrangeRight), attemptItem("d001-pron-02", ANSWERS.minimalPairRight)] },
      { db, userId: B, now: NOW },
    );
    expect(posted.status).toBe(200);
    await finishDay(db, B, 1, NOW);
    expect((await handleCheckIn({ id: randomUUID(), checkedInAt: new Date(NOW.getTime() - 60_000).toISOString() }, { db, userId: B, now: NOW })).status).toBe(200);
    await db.insert(srsCards).values({ userId: B, vocabId: "v-dog", direction: "en_th" }).onConflictDoNothing();
    await db.insert(srsReviews).values({ userId: B, vocabId: "v-dog", direction: "en_th", rating: 1, reviewedAt: NOW, stateAfter: {}, sessionId: REVIEW_SESSION });
    await db.insert(jigsawPieces).values({ userId: B, picture: 1, piece: 4, id: randomUUID(), cost: 5, boughtAt: NOW });
    await db.insert(jigsawSolved).values({ userId: B, picture: 1, id: randomUUID(), piecesOpen: 1, solvedAt: NOW });
    await db.insert(recordings).values({ userId: B, exerciseId: "d001-speak-01", objectKey: "test/b" });
    await sql`UPDATE attempts SET session_id = ${SESSION} WHERE user_id = ${B}`;
    const bNow = await readAll(B, ctx);
    expect(bNow.listDoneDays).not.toBe(aBefore.listDoneDays.split("local").join(C)); // B really has its own data now
    const aAfter = await readAll("local", ctx);
    for (const k of Object.keys(READS)) expect(aAfter[k], k).toBe(aBefore[k]);
  });
});

describe("coverage: every read in src/db/queries/ that takes a learner id is called above", () => {
  it("each exported function with a userId parameter is in READS or WRITES", () => {
    const dir = path.join(import.meta.dirname);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.includes(".test.") && f !== "auth.ts" && f !== "tx.ts");
    const missing: string[] = [];
    for (const f of files) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      for (const m of text.matchAll(/export (?:async )?function (\w+)\s*\(([^)]*)\)/g)) {
        if (!/\buserId\s*:/.test(m[2])) continue;
        if (!(m[1] in READS) && !(m[1] in WRITES)) missing.push(`${f}: ${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
