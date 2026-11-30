// use_in_sentence on the server: a self-rated answer that carries the typed sentence. The server runs the same automatic
// checks as the device (a form of the word, three words, the size cap) and stores the text as plain data.
// @vitest-environment node
import { asc } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { computeLessonScore } from "@/db/queries/progress";
import { attempts } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { gradeExercise } from "@/lib/answers/grade";
import type { AttemptAnswer } from "@/lib/attempts/contract";
import { getCheckpoint, getLesson, getTaughtWords, getVocabEntry, getVocabLookup } from "@/lib/content/repo";
import type { Exercise, Lesson } from "@/lib/content/schema";
import { handlePostAttempts, type AttemptsContent } from "./attempts-handler";
import { ANSWERS, attemptItem, NOW, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const ITEM: Exercise = { id: "d001-write-09", type: "use_in_sentence", instruction: { th: "แต่งประโยค" }, vocabId: "v-meet", prompt: "เล่าว่าพบใคร" };
const GHOST: Exercise = { id: "d001-write-08", type: "use_in_sentence", instruction: { th: "แต่งประโยค" }, vocabId: "v-ghost-word", prompt: "x" };
const day1 = (): Lesson => {
  const base = getLesson(1)!;
  return { ...base, sections: [...base.sections, { skill: "writing", title: { en: "Sentences", th: "แต่งประโยค" }, exercises: [ITEM, GHOST] }] };
};
const content: AttemptsContent = { getLesson: (d) => (d === 1 ? day1() : getLesson(d)), getCheckpoint: (d) => getCheckpoint(d), getTaughtWords: (d) => getTaughtWords(d), getVocab: (id) => getVocabEntry(id) };
const self = (rating: "ok" | "unsure", text?: string): AttemptAnswer => ({ kind: "self", rating, ...(text === undefined ? {} : { text }) });
const post = (...items: unknown[]) => handlePostAttempts({ attempts: items }, { db, userId, now: NOW, content });
const rows = () => db.select().from(attempts).orderBy(asc(attempts.createdAt), asc(attempts.id));

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("POST /api/attempts: use_in_sentence", () => {
  it("stores the rating and the sentence; correct follows the rating, the score is null (not in the lesson score)", async () => {
    const r = await post(attemptItem(ITEM.id, self("ok", "I met my friend today.")));
    expect(r.body).toMatchObject({ results: [{ status: "created", correct: true, score: null }] });
    expect(await rows()).toMatchObject([{ exerciseId: ITEM.id, exerciseType: "use_in_sentence", day: 1, skill: "writing", correct: true, score: null, answer: { kind: "self", rating: "ok", text: "I met my friend today." } }]);
  });

  it("ยังไม่มั่นใจ is stored as not correct, still with a null score", async () => {
    const r = await post(attemptItem(ITEM.id, self("unsure", "We meet at school.")));
    expect(r.body).toMatchObject({ results: [{ status: "created", correct: false, score: null }] });
  });

  it("the lesson score ignores it: one right graded answer plus a not-confident sentence is still 100%", async () => {
    await handlePostAttempts({ attempts: [attemptItem("d001-listen-01", ANSWERS.listenChooseRight), attemptItem(ITEM.id, self("unsure", "We meet at school."))] }, { db, userId, now: NOW, content });
    expect(await computeLessonScore(db, userId, 1)).toBe(1);
  });

  it("no empty credit: without a sentence, or with one that fails the automatic checks, nothing is stored", async () => {
    const r = await post(
      attemptItem(ITEM.id, self("ok")), attemptItem(ITEM.id, self("ok", "")), attemptItem(ITEM.id, self("ok", "I met.")),
      attemptItem(ITEM.id, self("ok", "I like my friend.")), attemptItem(ITEM.id, { kind: "text", text: "I met my friend." }),
    );
    expect((r.body as { results: { status: string; reason?: string }[] }).results.map((x) => [x.status, x.reason])).toEqual(Array(5).fill(["rejected", "kind_mismatch"]));
    expect(await rows()).toHaveLength(0);
  });

  it("the size cap is the contract's: 500 characters are stored, 501 make the item invalid (never truncated silently)", async () => {
    const fits = `I met ${"a".repeat(494)}`;
    expect(fits).toHaveLength(500);
    const r = await post(attemptItem(ITEM.id, self("ok", fits)), attemptItem(ITEM.id, self("ok", `${fits}a`)));
    expect((r.body as { results: { status: string; reason?: string }[] }).results.map((x) => [x.status, x.reason])).toEqual([["created", undefined], ["rejected", "invalid"]]);
    expect(((await rows())[0].answer as { text: string }).text).toHaveLength(500);
  });

  it("the text is stored exactly as typed, as data: markup, quotes and SQL are just characters", async () => {
    const nasty = `I met <script>alert("x")</script> '; DROP TABLE attempts; -- & my friend`;
    const r = await post(attemptItem(ITEM.id, self("ok", nasty)));
    expect(r.body).toMatchObject({ results: [{ status: "created" }] });
    expect(((await rows())[0].answer as { text: string }).text).toBe(nasty);
  });

  it("a character that cannot be stored makes the item invalid, the batch goes on", async () => {
    const r = await post(attemptItem(ITEM.id, self("ok", "I met my\u0000 friend.")), attemptItem(ITEM.id, self("ok", "I met my friend.")));
    expect((r.body as { results: { status: string }[] }).results.map((x) => x.status)).toEqual(["rejected", "created"]);
  });

  it("no retry round: a second attempt is refused", async () => {
    const r = await post(attemptItem(ITEM.id, self("ok", "I met my friend today."), { attemptNo: 2 }));
    expect(r.body).toMatchObject({ results: [{ status: "rejected", reason: "invalid" }] });
  });

  it("a word that is not in the bank cannot be checked: refused as unsupported", async () => {
    const r = await post(attemptItem(GHOST.id, self("ok", "I saw a ghost word.")));
    expect(r.body).toMatchObject({ results: [{ status: "rejected", reason: "unsupported" }] });
  });

  it("a speaking exercise takes no text: the old answer still works, one with text is refused", async () => {
    const r = await post(attemptItem("d001-speak-02", self("ok")), attemptItem("d001-speak-02", self("ok", "hello there my friend")));
    expect((r.body as { results: { status: string; reason?: string }[] }).results.map((x) => [x.status, x.reason])).toEqual([["created", undefined], ["rejected", "kind_mismatch"]]);
  });

  it("server and device agree on every sentence: the device checks with the page's lookup, the server with the bank", async () => {
    const lookup = getVocabLookup(["v-meet"]);
    const inputs = ["I met my friend.", "We meet at school.", "She meets me.", "Meeting friends is nice.", "I met.", "Nice to see you.", "I have 3 meets.", "meet", "I'm met", "meet meet meet", "MEET ME THERE", "I met ’em there"];
    const r = await post(...inputs.map((t) => attemptItem(ITEM.id, self("ok", t), { createdAt: NOW.toISOString() })));
    const server = (r.body as { results: { status: string; reason?: string }[] }).results.map((x) => (x.status === "created" ? "ok" : x.reason));
    const device = inputs.map((t) => { const g = gradeExercise(ITEM, self("ok", t), (id) => lookup[id]); return "error" in g ? g.error : "ok"; });
    expect(server).toEqual(device);
    expect(server.filter((x) => x === "ok").length).toBeGreaterThan(4);
    expect(server.filter((x) => x === "kind_mismatch").length).toBeGreaterThan(2);
  });
});
