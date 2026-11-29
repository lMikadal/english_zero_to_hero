// spell_word on the server: graded with the word of the vocabulary bank, the same answer the device gives.
// @vitest-environment node
import { asc } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { attempts } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { gradeExercise } from "@/lib/answers/grade";
import type { AttemptAnswer } from "@/lib/attempts/contract";
import { getCheckpoint, getLesson, getTaughtWords, getVocabEntry, getVocabLookup } from "@/lib/content/repo";
import type { Exercise, Lesson } from "@/lib/content/schema";
import { handlePostAttempts, type AttemptsContent } from "./attempts-handler";
import { attemptItem, NOW, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const SPELL: Exercise = { id: "d001-vocab-09", type: "spell_word", instruction: { th: "ฟังแล้วสะกดคำ" }, vocabId: "v-colour" };
const ELEVEN: Exercise = { id: "d001-vocab-07", type: "spell_word", instruction: { th: "ฟังแล้วสะกดคำ" }, vocabId: "v-eleven" };
const FAVOURITE: Exercise = { id: "d001-vocab-06", type: "spell_word", instruction: { th: "ฟังแล้วสะกดคำ" }, vocabId: "v-favourite" };
const ICE_CREAM: Exercise = { id: "d001-vocab-05", type: "spell_word", instruction: { th: "ฟังแล้วสะกดคำ" }, vocabId: "v-ice-cream" };
const GHOST: Exercise = { id: "d001-vocab-08", type: "spell_word", instruction: { th: "ฟังแล้วสะกดคำ" }, vocabId: "v-ghost-word" };
const day1 = (): Lesson => {
  const base = getLesson(1)!;
  return { ...base, sections: [...base.sections, { skill: "listening", title: { en: "Spelling", th: "สะกดคำ" }, exercises: [SPELL, GHOST, ELEVEN, FAVOURITE, ICE_CREAM] }] };
};
const content: AttemptsContent = { getLesson: (d) => (d === 1 ? day1() : getLesson(d)), getCheckpoint: (d) => getCheckpoint(d), getTaughtWords: (d) => getTaughtWords(d), getVocab: (id) => getVocabEntry(id) };
const text = (t: string): AttemptAnswer => ({ kind: "text", text: t });
const post = (...items: ReturnType<typeof attemptItem>[]) => handlePostAttempts({ attempts: items }, { db, userId, now: NOW, content });
const rows = () => db.select().from(attempts).orderBy(asc(attempts.createdAt), asc(attempts.id));

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("POST /api/attempts: spell_word", () => {
  it("a right spelling is stored correct with score 1, as a vocabulary attempt of the day", async () => {
    const r = await post(attemptItem(SPELL.id, text("colour")));
    expect(r.body).toMatchObject({ results: [{ status: "created", correct: true, score: 1 }] });
    expect(await rows()).toMatchObject([{ exerciseId: SPELL.id, exerciseType: "spell_word", day: 1, skill: "vocabulary", correct: true, score: 1, attemptNo: 1, answer: { kind: "text", text: "colour" } }]);
  });

  it("the other accepted spelling, any case, outer spaces: right", async () => {
    const r = await post(attemptItem(SPELL.id, text("  COLOR ")));
    expect(r.body).toMatchObject({ results: [{ status: "created", correct: true, score: 1 }] });
  });

  it("a wrong spelling is stored wrong with score 0 (it counts in the lesson score like a wrong dictation)", async () => {
    const r = await post(attemptItem(SPELL.id, text("colur")));
    expect(r.body).toMatchObject({ results: [{ status: "created", correct: false, score: 0 }] });
    expect(await rows()).toMatchObject([{ correct: false, score: 0 }]);
  });

  it("the retry round's second attempt is accepted (retryable like dictation)", async () => {
    const r = await post(attemptItem(SPELL.id, text("colur")), attemptItem(SPELL.id, text("colour"), { attemptNo: 2, createdAt: NOW.toISOString() }));
    expect(r.body).toMatchObject({ results: [{ status: "created", correct: false }, { status: "created", correct: true }] });
    expect((await rows()).map((x) => x.attemptNo).sort()).toEqual([1, 2]);
  });

  it("an answer of another kind is refused and nothing is stored", async () => {
    const r = await post(attemptItem(SPELL.id, { kind: "self", rating: "ok" }));
    expect(r.body).toMatchObject({ results: [{ status: "rejected", reason: "kind_mismatch" }] });
    expect(await rows()).toHaveLength(0);
  });

  it("a word that is not in the bank cannot be graded: refused as unsupported, never stored as wrong", async () => {
    const r = await post(attemptItem(GHOST.id, text("ghost")));
    expect(r.body).toMatchObject({ results: [{ status: "rejected", reason: "unsupported" }] });
    expect(await rows()).toHaveLength(0);
  });

  it("the default content (no seam) also reaches the bank: an unknown exercise id is unknown, not a crash", async () => {
    const r = await handlePostAttempts({ attempts: [attemptItem("d001-vocab-77", text("x"))] }, { db, userId, now: NOW });
    expect(r.body).toMatchObject({ results: [{ status: "rejected", reason: "unknown_exercise" }] });
  });

  it("a digit is stored WRONG for a number word (spelling-only comparison), the word itself right", async () => {
    const r = await post(attemptItem(ELEVEN.id, text("11")), attemptItem(ELEVEN.id, text("Eleven "), { attemptNo: 2, createdAt: NOW.toISOString() }));
    expect(r.body).toMatchObject({ results: [{ status: "created", correct: false, score: 0 }, { status: "created", correct: true, score: 1 }] });
  });

  it("server and device agree on the spelling-only cases too: digits, contraction-like answers, UK/US, inner spaces", async () => {
    const cases: [Exercise, string, boolean][] = [
      [ELEVEN, "11", false], [ELEVEN, "Eleven ", true], [ELEVEN, "eleven's", false], [ELEVEN, "1 1", false], [ELEVEN, "eleven.", true],
      [FAVOURITE, "favorite", true], [FAVOURITE, "favourite", true], [FAVOURITE, "favorit", false],
      [ICE_CREAM, "ice  cream", true], [ICE_CREAM, "icecream", false], [ICE_CREAM, "ice-cream", false],
      [SPELL, "it's", false], [SPELL, "100", false],
    ];
    const lookup = getVocabLookup(["v-eleven", "v-favourite", "v-ice-cream", "v-colour"]);
    expect(Object.keys(lookup).sort()).toEqual(["v-colour", "v-eleven", "v-favourite", "v-ice-cream"]); // the bank has all four
    const r = await post(...cases.map(([ex, t]) => attemptItem(ex.id, text(t), { createdAt: NOW.toISOString() })));
    const server = (r.body as { results: { status: string; correct?: boolean }[] }).results.map((x) => (x.status === "created" ? x.correct : x.status));
    const device = cases.map(([ex, t]) => { const g = gradeExercise(ex, text(t), (id) => lookup[id]); return "error" in g ? g.error : g.correct; });
    expect(server).toEqual(device);
    expect(server).toEqual(cases.map(([, , want]) => want));
  });

  it("server and device agree on every answer: the device grades with the page's lookup, the server with the bank", async () => {
    const lookup = getVocabLookup(["v-colour"]);
    const inputs = ["colour", "color", "Colour", " color ", "colur", "colours", "coluor", "kolor", "c", "colour colour"];
    const r = await post(...inputs.map((t) => attemptItem(SPELL.id, text(t), { createdAt: NOW.toISOString() })));
    const server = (r.body as { results: { correct?: boolean; score?: number | null }[] }).results.map((x) => [x.correct, x.score]);
    const device = inputs.map((t) => { const g = gradeExercise(SPELL, text(t), (id) => lookup[id]); return "error" in g ? ["error", null] : [g.correct, g.score]; });
    expect(server).toEqual(device);
    expect(server.filter(([c]) => c === true)).toHaveLength(4);
  });
});
