// @vitest-environment node
// POST /api/attempts for weakness drills and retests (docs/PROGRESS.md 3.1): an item is stored only when it belongs to the
// drill or retest the server builds for that weakness, local date and round; it carries the weakness tag; it never touches
// the lesson's progress.
import { randomUUID } from "node:crypto";
import { asc, sql as dsql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { attempts, progress } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { AttemptAnswer, AttemptInput } from "@/lib/attempts/contract";
import type { Exercise, Lesson, VocabItem } from "@/lib/content/schema";
import { dictationLesson } from "@/lib/drills/test-fixtures";
import type { DrillItem } from "@/lib/drills/types";
import { weaknessTag, type Weakness } from "@/lib/progress/weakness";
import { handlePostAttempts, type AttemptsContent } from "./attempts-handler";
import { loadDrillSession } from "./drill-session";
import { NOW, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const DATE = "2026-11-25"; // NOW is 17:00 in Bangkok on this date
const YESTERDAY = new Date("2026-11-24T05:00:00Z");
const DICTATION: Weakness = { angle: "exerciseType", key: "dictation" };
const WORDS = ["v-cat", "v-dog", "v-sun", "v-red", "v-big", "v-hat", "v-cup", "v-pen"];
const CAT: Weakness = { angle: "vocab", key: "vocab:v-cat" };
const SESSION = "55555555-5555-4555-8555-555555555555";

const full = (day: number, sections: Lesson["sections"], vocab: string[] = []): Lesson => ({
  day, phase: 1, week: 1, type: "lesson", cefr: "A1", title: { en: `Day ${day}`, th: `วันที่ ${day}` }, objectives: [{ en: "x", th: "ไทย" }],
  estimatedMinutes: 10, vocab, sections,
});
const LESSONS: Record<number, Lesson> = {
  1: full(1, dictationLesson(1, 10).lesson.sections, WORDS),
  2: full(2, dictationLesson(2, 10).lesson.sections),
  3: full(3, dictationLesson(3, 10).lesson.sections),
};
const entry = (id: string): VocabItem => ({
  id, word: id.slice(2), pos: "noun", oxford: { list: "3000", level: "A1" }, ipa: { us: "x", uk: "x" }, th: "คำ", topics: ["home"],
  examples: [{ en: `A ${id.slice(2)} is here.`, th: "ตัวอย่าง" }],
});
const content: AttemptsContent = {
  getLesson: (d) => LESSONS[d] ?? null,
  getCheckpoint: () => null,
  getTaughtWords: () => new Map(),
  getVocab: (id) => (WORDS.includes(id) ? entry(id) : null),
};

const post = (items: AttemptInput[]) => handlePostAttempts({ attempts: items }, { db, userId, now: NOW, content });
const rows = () => db.select().from(attempts).where(dsql`${attempts.source} IN ('drill', 'retest')`).orderBy(asc(attempts.createdAt), asc(attempts.id));
const progressRows = () => db.select().from(progress).orderBy(asc(progress.day));
const session = async (w: Weakness, round = 0) => {
  const s = await loadDrillSession(db, userId, w, DATE, round, content);
  if (!s.ok) throw new Error(`no session: ${s.reason}`);
  return s;
};

/** A right answer for the fixture's items: dictations say "Sentence <day> <n>", generated items name their words. */
function rightAnswer(ex: Exercise): AttemptAnswer {
  if (ex.type === "dictation") return { kind: "text", text: ex.audioText };
  if (ex.type === "spell_word") return { kind: "text", text: ex.vocabId.slice(2) };
  if (ex.type === "vocab_match") return { kind: "match", pairs: Object.fromEntries(ex.pairs.map((p) => [p.vocabId, p.vocabId])) };
  if (ex.type === "use_in_sentence") return { kind: "self", rating: "ok", text: `I like the ${ex.vocabId.slice(2)} a lot.` };
  throw new Error(`no answer for ${ex.type}`);
}

function item(it: DrillItem, source: "drill" | "retest", w: Weakness, over: Partial<AttemptInput> = {}): AttemptInput {
  return {
    id: randomUUID(), exerciseId: it.id, sessionId: SESSION, source, attemptNo: 1, answer: rightAnswer(it.exercise),
    createdAt: new Date(NOW.getTime() - 60_000).toISOString(), drill: { weakness: weaknessTag(w), date: DATE, round: 0 }, ...over,
  };
}

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 3);
  await db.execute(dsql`UPDATE profiles SET start_date = '2026-11-01' WHERE user_id = ${userId}`);
  // days 1 and 2 finished yesterday; day 3 is the current day, started today
  await db.insert(progress).values([
    { userId, day: 1, status: "done", startedAt: YESTERDAY, completedAt: YESTERDAY, score: 0.5 },
    { userId, day: 2, status: "done", startedAt: YESTERDAY, completedAt: YESTERDAY, score: 0.5 },
    { userId, day: 3, status: "in_progress", startedAt: NOW },
  ]);
  // dictation (and v-cat) answered wrong often yesterday: weak points when today began
  await lessonRows(6, 4, "dictation", []);
  await lessonRows(5, 5, "listen_choose", ["vocab:v-cat"]);
});

/** `n` lesson answers of one exercise type yesterday, `wrong` of them wrong. */
async function lessonRows(n: number, wrong: number, exerciseType: string, tags: string[]) {
  await db.insert(attempts).values(Array.from({ length: n }, (_, i) => ({
    id: randomUUID(), userId, exerciseId: "d001-listen-01", day: 1, skill: "listening" as const, exerciseType, correct: i >= wrong, score: i >= wrong ? 1 : 0,
    tags, source: "lesson" as const, attemptNo: 1, createdAt: new Date(YESTERDAY.getTime() - i * 60_000),
  })));
}
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("drill and retest answers", () => {
  it("stores a drill answer with source drill, the weakness tag, the lesson's day and skill, and returns the grade", async () => {
    const s = await session(DICTATION);
    const a = item(s.drill[0], "drill", DICTATION);
    const res = await post([a]);
    expect(res.body).toEqual({ results: [{ id: a.id, status: "created", correct: true, score: 1 }] });
    const [row] = await rows();
    expect(row).toMatchObject({
      id: a.id, exerciseId: s.drill[0].id, day: s.drill[0].day, skill: "listening", exerciseType: "dictation", source: "drill",
      tags: ["weakness:exerciseType:dictation"], sessionId: SESSION, attemptNo: 1, score: 1,
    });
  });

  it("stores a retest answer as retest", async () => {
    const s = await session(DICTATION);
    const a = item(s.retest[0], "retest", DICTATION, { answer: { kind: "text", text: "wrong" } });
    expect((await post([a])).body).toEqual({ results: [{ id: a.id, status: "created", correct: false, score: 0 }] });
    expect((await rows())[0]).toMatchObject({ source: "retest", tags: ["weakness:exerciseType:dictation"] });
  });

  it("rejects an exercise that is not part of that drill or retest", async () => {
    const s = await session(DICTATION);
    const asDrill = item(s.retest[0], "drill", DICTATION); // a retest item sent as a drill answer
    const asRetest = item(s.drill[0], "retest", DICTATION); // a drill item sent as a retest answer
    const unfinished: AttemptInput = { ...item(s.drill[0], "drill", DICTATION), exerciseId: "d003-listen-01", answer: { kind: "text", text: "Sentence 3 1" } };
    const results = (await post([asDrill, asRetest, unfinished])).body;
    expect(results).toEqual({
      results: [asDrill, asRetest, unfinished].map((a) => ({ id: a.id, status: "rejected", reason: "not_in_session" })),
    });
    expect(await rows()).toHaveLength(0);
  });

  it("is idempotent: the same id twice is stored once", async () => {
    const s = await session(DICTATION);
    const a = item(s.drill[1], "drill", DICTATION);
    await post([a]);
    expect((await post([a])).body).toEqual({ results: [{ id: a.id, status: "duplicate", correct: true, score: 1 }] });
    expect(await rows()).toHaveLength(1);
  });

  it("never touches progress: no row is created or changed", async () => {
    const before = await progressRows();
    const s = await session(DICTATION);
    await post([...s.drill.map((it) => item(it, "drill", DICTATION)), ...s.retest.map((it) => item(it, "retest", DICTATION, { sessionId: randomUUID() }))]);
    expect(await rows()).toHaveLength(s.drill.length + s.retest.length);
    expect(await progressRows()).toEqual(before);
  });

  it("stores a generated vocab item with its word's day, the vocabulary skill and the word's tag", async () => {
    // the other words are often answered wrong in lessons (weak), so they fill the session
    await db.insert(attempts).values(
      WORDS.flatMap((w) => Array.from({ length: 5 }, (_, i) => ({
        id: randomUUID(), userId, exerciseId: "d001-listen-01", day: 1, skill: "listening" as const, exerciseType: "dictation", correct: false, score: 0,
        tags: [`vocab:${w}`], source: "lesson" as const, attemptNo: 1, createdAt: new Date(YESTERDAY.getTime() - i * 60_000),
      }))),
    );
    const s = await session(CAT);
    const spell = [...s.drill, ...s.retest].find((i) => i.exercise.type === "spell_word")!;
    const mode = s.drill.includes(spell) ? "drill" : "retest";
    const a = item(spell, mode, CAT);
    expect((await post([a])).body).toEqual({ results: [{ id: a.id, status: "created", correct: true, score: 1 }] });
    const [row] = await rows();
    expect(row).toMatchObject({ exerciseId: spell.id, day: 1, skill: "vocabulary", exerciseType: "spell_word", source: mode });
    expect(row.tags).toEqual([`vocab:${spell.id.slice("g.spell.".length)}`, "weakness:vocab:v-cat"].sort());
  });

  it("refuses inconsistent items as invalid", async () => {
    const s = await session(DICTATION);
    const base = item(s.drill[2], "drill", DICTATION);
    const noMeta: AttemptInput = { ...base, id: randomUUID(), drill: undefined };
    const metaOnLesson = { ...base, id: randomUUID(), source: "lesson" as const };
    const generatedAsLesson: AttemptInput = { ...base, id: randomUUID(), source: "lesson", drill: undefined, exerciseId: "g.spell.v-cat", answer: { kind: "text", text: "cat" } };
    const retry = { ...base, id: randomUUID(), attemptNo: 2 as const };
    const future = { ...base, id: randomUUID(), drill: { weakness: weaknessTag(DICTATION), date: "2026-11-26", round: 0 } };
    const badTag = { ...base, id: randomUUID(), drill: { weakness: "dictation", date: DATE, round: 0 } };
    const sound = { ...base, id: randomUUID(), drill: { weakness: "weakness:phoneme:ae", date: DATE, round: 0 } };
    const beforeStart = { ...base, id: randomUUID(), createdAt: "2026-10-20T05:00:00Z", drill: { weakness: weaknessTag(DICTATION), date: "2026-10-20", round: 0 } };
    const all = [noMeta, metaOnLesson, generatedAsLesson, retry, future, badTag, beforeStart];
    const res = await post(all);
    expect(res.body).toEqual({ results: all.map((a) => ({ id: a.id, status: "rejected", reason: "invalid" })) });
    // a sound that is weak has no set yet (no sound drills): nothing belongs to it
    await lessonRows(5, 5, "minimal_pair", ["phoneme:ae"]);
    expect((await post([sound])).body).toEqual({ results: [{ id: sound.id, status: "rejected", reason: "not_in_session" }] });
    expect(await rows()).toHaveLength(0);
  });

  it("one answer per exercise per session: a second one (new id, same session) is refused, in one batch or later", async () => {
    const s = await session(DICTATION);
    const first = item(s.retest[0], "retest", DICTATION, { answer: { kind: "text", text: "wrong" } });
    const again = item(s.retest[0], "retest", DICTATION);
    expect((await post([first, again])).body).toEqual({ results: [
      { id: first.id, status: "created", correct: false, score: 0 },
      { id: again.id, status: "rejected", reason: "already_answered" },
    ] });
    const later = item(s.retest[0], "retest", DICTATION);
    expect((await post([later])).body).toEqual({ results: [{ id: later.id, status: "rejected", reason: "already_answered" }] });
    expect(await rows()).toHaveLength(1);
  });

  it("the answer must be dated on the set's local date (a pass cannot be dated on another day)", async () => {
    const s = await session(DICTATION);
    const backdated = item(s.retest[0], "retest", DICTATION, { createdAt: YESTERDAY.toISOString() });
    expect((await post([backdated])).body).toEqual({ results: [{ id: backdated.id, status: "rejected", reason: "invalid" }] });
    expect(await rows()).toHaveLength(0);
  });

  it("the round must be today's round: the number of retests of this weakness finished today", async () => {
    const s0 = await session(DICTATION, 0);
    const ahead = item(s0.drill[0], "drill", DICTATION, { drill: { weakness: weaknessTag(DICTATION), date: DATE, round: 1 } });
    expect((await post([ahead])).body).toEqual({ results: [{ id: ahead.id, status: "rejected", reason: "wrong_round" }] });

    // finish round 0's retest (8 answers in one session): today's round becomes 1
    const sitting = s0.retest.map((it) => item(it, "retest", DICTATION));
    await post(sitting);
    const old = item(s0.drill[0], "drill", DICTATION, { sessionId: randomUUID() });
    expect((await post([old])).body).toEqual({ results: [{ id: old.id, status: "rejected", reason: "wrong_round" }] });
    // a resent answer of the finished sitting is still a duplicate, not refused
    expect((await post([sitting[7]])).body).toEqual({ results: [{ id: sitting[7].id, status: "duplicate", correct: true, score: 1 }] });
  });

  it("refuses answers for a weakness that is not weak now, or already fixed", async () => {
    const s = await session(DICTATION);
    const reading = item(s.drill[0], "drill", { angle: "skill", key: "reading" });
    expect((await post([reading])).body).toEqual({ results: [{ id: reading.id, status: "rejected", reason: "weakness_closed" }] });

    // two passed retests on two earlier days: fixed
    for (const daysAgo of [2, 1]) {
      const sessionId = randomUUID();
      await db.insert(attempts).values(Array.from({ length: 8 }, (_, i) => ({
        id: randomUUID(), userId, exerciseId: `d002-listen-0${i + 1}`, day: 2, skill: "listening" as const, exerciseType: "dictation", correct: true, score: 1,
        tags: [weaknessTag(DICTATION)], source: "retest" as const, sessionId, attemptNo: 1, createdAt: new Date(NOW.getTime() - daysAgo * 86_400_000 + i * 1000),
      })));
    }
    const fixed = item(s.drill[0], "drill", DICTATION);
    expect((await post([fixed])).body).toEqual({ results: [{ id: fixed.id, status: "rejected", reason: "weakness_closed" }] });
  });
});
