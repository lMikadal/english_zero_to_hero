// POST /api/attempts: parse -> look up in content -> grade -> store, all on the server (docs/ARCHITECTURE.md 5.1).
// One bad item never fails the batch: it is answered `rejected` and the rest is stored.
import { answeredInSitting, getCheckpointGate, hasEarlierAnswer } from "@/db/queries/checkpoints";
import { getDayStatus } from "@/db/queries/practice";
import { findStoredGrade, getProfileShared, insertAttempt, markInProgress, refreshDoneScore } from "@/db/queries/attempts";
import { isDataError, withTransactionRetry } from "@/db/queries/tx";
import type { Db } from "@/db/types";
import { gradeExercise, isAttemptNoAllowed } from "@/lib/answers/grade";
import { acceptedSpellings, type SpellEntry } from "@/lib/answers/spell-word";
import { parseAttemptBatch, type AttemptInput, type AttemptResult, type PostAttemptsResponse } from "@/lib/attempts/contract";
import { attemptSkill, deriveTags, findExercise, type HasSections } from "@/lib/attempts/derive";
import { isDayUnlocked } from "@/lib/attempts/unlock";
import type { Checkpoint } from "@/lib/content/checkpoint-schema";
import { getCheckpoint, getLesson, getPhonemeDrill, getTaughtWords, getVocabEntry } from "@/lib/content/repo";
import { hasRole } from "@/lib/progress/sources";
import { isPhonemeDrillId, type Lesson, type PhonemeDrill } from "@/lib/content/schema";
import { isGeneratedId } from "@/lib/drills/generated";
import { buildDrillSession, drillGate, findSessionItem, type DrillGate, type DrillSession } from "@/lib/drills/session";
import { isValidDate, localDate } from "@/lib/progress/dates";
import { parseWeaknessTag, weaknessTag } from "@/lib/progress/weakness";
import { answeredInDrillSession, loadDrillData, storedGrades } from "@/db/queries/drills";
import { clampTimestamp, timestampFloor } from "./clamp";
import { drillContent } from "./drill-session";

export type HandlerDeps = { db: Db; userId: string; now: Date };
export type HandlerResult<T> = { status: 200; body: T } | { status: 400 | 409 | 503; body: { error: string } };

/**
 * A sound drill file exists but cannot be loaded (a broken or half-deployed file): the drill answers of the batch cannot be
 * checked now. The whole request answers 503, which the offline queue retries, instead of rejecting answers for good.
 */
class DrillContentUnavailable extends Error {}

/** The day in the id: `d031-...` is the lesson of day 31, `c030-...` the checkpoint taken after day 30 (its attempts belong to day 30). */
const dayOf = (exerciseId: string) => Number(exerciseId.slice(1, 4));
const isCheckpointId = (exerciseId: string) => exerciseId.startsWith("c");
const isCheckpointSource = (source: AttemptInput["source"]) => source === "checkpoint" || source === "checkpoint_retake";

type Prepared = { index: number; a: AttemptInput; day: number; container: HasSections; found: NonNullable<ReturnType<typeof findExercise>>; tags: string[] };

/** Where exercises come from; a test seam (default: the content files). */
export type AttemptsContent = {
  getLesson(day: number): Lesson | null;
  getCheckpoint(afterDay: number): Checkpoint | null;
  getTaughtWords(day: number): ReadonlyMap<string, string>;
  /** The bank entry of a word an exercise names by id (spell_word is graded against its spellings). Default: the content files. */
  getVocab?(vocabId: string): (SpellEntry & { pos?: string }) | null;
  /** The sound drill file of a phoneme code (content/drills/), or null. Default: the content files. */
  getPhonemeDrill?(code: string): PhonemeDrill | null;
};
// wrappers, not the functions themselves: each call goes through the module, so a test can spy on the repo
const repoContent: AttemptsContent = {
  getLesson: (d) => getLesson(d), getCheckpoint: (d) => getCheckpoint(d), getTaughtWords: (d) => getTaughtWords(d), getVocab: (id) => getVocabEntry(id),
  getPhonemeDrill: (code) => getPhonemeDrill(code),
};
/** An item that exists only inside a drill or retest set: a generated vocab item or a sound drill file item. */
const isDrillOnlyId = (id: string) => isGeneratedId(id) || isPhonemeDrillId(id);

export async function handlePostAttempts(body: unknown, { db, userId, now, content = repoContent }: HandlerDeps & { content?: AttemptsContent }): Promise<HandlerResult<PostAttemptsResponse>> {
  const parsed = parseAttemptBatch(body);
  if (!parsed.ok) return { status: 400, body: { error: "invalid_body" } };

  // Content is read once per request (each lesson or checkpoint, and each day's taught words), never once per item. A
  // file that fails to load only affects its own items: they are answered `unknown_exercise`.
  const containers = new Map<string, HasSections | null>();
  const containerFor = (checkpoint: boolean, day: number): HasSections | null => {
    const key = `${checkpoint ? "c" : "d"}${day}`;
    if (!containers.has(key)) {
      try {
        containers.set(key, checkpoint ? content.getCheckpoint(day) : content.getLesson(day));
      } catch (err) {
        console.error(`[attempts] ${checkpoint ? "checkpoint" : "lesson"} for day ${day} failed to load:`, err);
        containers.set(key, null);
      }
    }
    return containers.get(key)!;
  };
  const taught = new Map<number, ReturnType<typeof getTaughtWords> | null>();
  const taughtFor = (day: number) => {
    if (!taught.has(day)) {
      try {
        taught.set(day, content.getTaughtWords(day));
      } catch (err) {
        console.error(`[attempts] taught words for day ${day} failed to load:`, err);
        taught.set(day, null);
      }
    }
    return taught.get(day)!;
  };

  // the same spellings the page's lookup gives the device (acceptedSpellings), read from the bank; a bank that fails to load = no word
  const gradeWords = (vocabId: string) => {
    try {
      const entry = (content.getVocab ?? getVocabEntry)(vocabId);
      return entry ? { word: entry.word, pos: entry.pos, forms: entry.forms, spellings: acceptedSpellings(entry) } : null;
    } catch (err) {
      console.error(`[attempts] vocabulary entry ${vocabId} failed to load:`, err);
      return null;
    }
  };

  const fixed: (AttemptResult | undefined)[] = new Array(parsed.items.length);
  const work: Prepared[] = [];
  const drillWork: { index: number; a: AttemptInput }[] = [];
  parsed.items.forEach((item, index) => {
    if (!item.ok) {
      fixed[index] = { id: item.id, status: "rejected", reason: "invalid" };
      return;
    }
    const a = item.attempt;
    // `c…` ids are checkpoint exercises: source checkpoint or checkpoint_retake, first try only. A `d…` id never uses
    // those two sources (the server alone decides which of them a checkpoint answer is stored as).
    const checkpoint = isCheckpointId(a.exerciseId);
    if (checkpoint ? !isCheckpointSource(a.source) || a.attemptNo !== 1 : isCheckpointSource(a.source)) {
      fixed[index] = { id: a.id, status: "rejected", reason: "invalid" };
      return;
    }
    // A drill or retest answer names the set it belongs to (and only those answers may: a generated vocab item or a sound drill
    // item exists only inside a drill). Its exercise is looked up in that set, inside the transaction below. Drills have no retry round.
    const drill = hasRole(a.source, "drillActivity");
    if (drill !== (a.drill !== undefined) || (isDrillOnlyId(a.exerciseId) && !drill) || (drill && a.attemptNo !== 1)) {
      fixed[index] = { id: a.id, status: "rejected", reason: "invalid" };
      return;
    }
    if (drill) {
      drillWork.push({ index, a });
      return;
    }
    const day = dayOf(a.exerciseId);
    const container = containerFor(checkpoint, day);
    const found = container ? findExercise(container, a.exerciseId) : undefined;
    const words = container && found ? taughtFor(day) : null;
    if (!container || !found || !words) {
      fixed[index] = { id: a.id, status: "rejected", reason: "unknown_exercise" };
      return;
    }
    work.push({ index, a, day, container, found, tags: deriveTags(container, found.exercise, found.section, words) });
  });

  // Lesson rows are written in id order whatever the request order, so two batches with the same ids can never wait on each
  // other in a cycle (deadlock). Results go back in request order. Array.sort is stable: a repeated id keeps its order.
  // Checkpoint rows go first, in REQUEST order: when one exercise appears twice in a batch the first one sent is the answer
  // that counts, never the one with the smaller id (a deadlock between two such batches is retried by withTransactionRetry).
  const byId = (x: Prepared, y: Prepared) => (x.a.id < y.a.id ? -1 : x.a.id > y.a.id ? 1 : 0);

  let results: AttemptResult[];
  try {
    results = await storeAll();
  } catch (err) {
    if (!(err instanceof DrillContentUnavailable)) throw err;
    console.error(`[attempts] ${err.message}; answering 503 so the queue retries`);
    return { status: 503, body: { error: "content_unavailable" } };
  }
  return { status: 200, body: { results } };

  async function storeAll(): Promise<AttemptResult[]> {
    return withTransactionRetry(db, async (tx) => {
      const out = [...fixed];
      const profile = await getProfileShared(tx, userId);
      const floor = timestampFloor(now, profile.startDate, profile.timezone);
      const drillPrepared = drillWork.length === 0 ? [] : await prepareDrillItems(tx);
      const ordered = [
        ...work.filter((w) => isCheckpointId(w.a.exerciseId)),
        ...[...work.filter((w) => !isCheckpointId(w.a.exerciseId)), ...drillPrepared].sort(byId),
      ];

      /**
       * Drill and retest answers (docs/PROGRESS.md 3.1). An attempt id already stored is a duplicate (a resend), whatever the
       * rest says. Otherwise, in this order:
       * - `invalid`: the date is not a real date between the start floor and today, or the answer (its clamped time) is not
       *   dated on that local date (so one sitting cannot be dated on two days to count as two passes);
       * - `weakness_closed`: the weakness was not weak when that day began, or it is fixed (drillGate);
       * - `wrong_round`: the round is not that day's round (retests of it finished that day);
       * - `not_in_session`: the exercise is not in the drill (source drill) or retest (source retest) of that set, built again
       *   here from the learner's data the same way the page built it;
       * - `already_answered`: the session already has an answer to that exercise (earlier in this batch, or stored).
       * The stored tags are the exercise's own plus the weakness tag. Data is read once and each gate and set built once.
       */
      async function prepareDrillItems(t: typeof tx): Promise<Prepared[]> {
        const stored = await storedGrades(t, userId, drillWork.map(({ a }) => a.id));
        const fresh = drillWork.filter(({ index, a }) => {
          const grade = stored.get(a.id);
          if (grade) out[index] = { id: a.id, status: "duplicate", ...grade };
          return !grade;
        });
        if (fresh.length === 0) return [];
        const vocab = fresh.some(({ a }) => parseWeaknessTag(a.drill!.weakness)?.angle === "vocab");
        const data = await loadDrillData(t, userId, profile.timezone, vocab ? { reviewsBefore: now } : {});
        const today = localDate(now, profile.timezone);
        const earliest = localDate(floor, profile.timezone);
        const c = drillContent(content);
        const gates = new Map<string, DrillGate>();
        const sessions = new Map<string, DrillSession>();
        const inBatch = new Set<string>(); // session + exercise of the answers accepted so far, in request order
        const prepared: Prepared[] = [];
        for (const { index, a } of fresh) {
          const meta = a.drill!;
          const w = parseWeaknessTag(meta.weakness);
          const createdAt = clampTimestamp(a.createdAt, now, floor);
          if (!w || !isValidDate(meta.date) || meta.date > today || meta.date < earliest || localDate(createdAt, profile.timezone) !== meta.date) {
            out[index] = { id: a.id, status: "rejected", reason: "invalid" };
            continue;
          }
          const tag = weaknessTag(w);
          const gateKey = `${tag}|${meta.date}`;
          if (!gates.has(gateKey)) gates.set(gateKey, drillGate(data, w, meta.date, now));
          const gate = gates.get(gateKey)!;
          if (!gate.open) {
            out[index] = { id: a.id, status: "rejected", reason: "weakness_closed" };
            continue;
          }
          if (meta.round !== gate.round) {
            out[index] = { id: a.id, status: "rejected", reason: "wrong_round" };
            continue;
          }
          const key = `${gateKey}|${meta.round}`;
          if (!sessions.has(key)) sessions.set(key, buildDrillSession(data, c, w, meta.date, meta.round));
          const session = sessions.get(key)!;
          if (!session.ok && session.reason === "unavailable") throw new DrillContentUnavailable(`the drill file of ${tag} cannot be loaded`);
          const it = session.ok ? findSessionItem(session, a.source === "retest" ? "retest" : "drill", a.exerciseId) : null;
          if (!it) {
            out[index] = { id: a.id, status: "rejected", reason: "not_in_session" };
            continue;
          }
          const once = `${a.sessionId}|${a.exerciseId}`;
          if (inBatch.has(once)) {
            out[index] = { id: a.id, status: "rejected", reason: "already_answered" };
            continue;
          }
          inBatch.add(once);
          // a lesson exercise is tagged within its own lesson (sound exercises read the lesson's phoneme_intro); a generated or
          // sound drill item alone (a sound drill item always carries `phonemes`, so it is tagged with its sound)
          const lesson = isDrillOnlyId(it.id) ? null : containerFor(false, it.day);
          const found = lesson ? findExercise(lesson, it.id) : undefined;
          const section = found?.section ?? { ...it.section, exercises: [it.exercise] };
          const container = lesson ?? { sections: [section] };
          const words = taughtFor(it.day) ?? new Map<string, string>();
          const tags = [...new Set([...deriveTags(container, it.exercise, section, words), tag])].sort();
          prepared.push({ index, a, day: it.day, container, found: { section, exercise: it.exercise }, tags });
        }
        return prepared;
      }
      const firstCreated = new Map<number, Date>(); // day -> earliest created_at of a newly stored attempt
      // a checkpoint that has not been taken holds day A+1 back: the highest playable day is then A (docs/plans/checkpoint-plan.md D1)
      const { playableDay } = await getCheckpointGate(tx, userId, profile, content);

      for (const w of ordered) {
        const { a, day, found } = w;
        if (!isDayUnlocked(day, playableDay)) {
          out[w.index] = { id: a.id, status: "rejected", reason: "locked_day" };
          continue;
        }
        // A source that never touches progress (practice) replays finished days only (plan U2). No lock: a done day
        // never stops being done.
        if (!hasRole(a.source, "touchesProgress") && (await getDayStatus(tx, userId, day)) !== "done") {
          out[w.index] = { id: a.id, status: "rejected", reason: "not_finished" };
          continue;
        }
        const grade = gradeExercise(found.exercise, a.answer, gradeWords);
        if ("error" in grade) {
          out[w.index] = { id: a.id, status: "rejected", reason: grade.error };
          continue;
        }
        if (!isAttemptNoAllowed(found.exercise.type, a.attemptNo)) {
          out[w.index] = { id: a.id, status: "rejected", reason: "invalid" };
          continue;
        }

        const createdAt = clampTimestamp(a.createdAt, now, floor);
        try {
          // a savepoint per item: a database error in one item rolls back only that item
          out[w.index] = await tx.transaction(async (sp) => {
            // D11: the first answer a learner ever gives to a checkpoint exercise is `checkpoint`, every later one `checkpoint_retake`
            const checkpoint = isCheckpointId(a.exerciseId);
            // One answer per exercise per sitting: a second one (any attempt id, any client time) is refused, so it can never
            // replace the first. The same attempt id is a retry and falls through to `duplicate`. The partial unique index
            // attempts_checkpoint_one_answer_idx is the backstop.
            if (checkpoint && (await answeredInSitting(sp, userId, a.sessionId, a.exerciseId, a.id))) return { id: a.id, status: "rejected" as const, reason: "already_answered" as const };
            // the same for a weakness drill or retest session (attempts_drill_one_answer_idx is the backstop)
            if (a.drill && (await answeredInDrillSession(sp, userId, a.sessionId, a.exerciseId, a.id))) return { id: a.id, status: "rejected" as const, reason: "already_answered" as const };
            const source = checkpoint ? ((await hasEarlierAnswer(sp, userId, a.exerciseId, a.id)) ? "checkpoint_retake" : "checkpoint") : a.source;
            const created = await insertAttempt(sp, {
              id: a.id,
              userId,
              exerciseId: a.exerciseId,
              day,
              skill: attemptSkill(found.section, found.exercise),
              exerciseType: found.exercise.type,
              correct: grade.correct,
              score: grade.score,
              answer: a.answer,
              durationMs: a.durationMs ?? null,
              tags: w.tags,
              source,
              sessionId: a.sessionId,
              attemptNo: a.attemptNo,
              createdAt,
            });
            // a checkpoint answer is acknowledged without its grade (D5)
            if (created) return checkpoint ? { id: a.id, status: "created" as const } : { id: a.id, status: "created" as const, ...grade };
            // the id exists: report what was stored, never the grade of this (possibly different) payload
            if (checkpoint) return { id: a.id, status: "duplicate" as const };
            return { id: a.id, status: "duplicate" as const, ...(await findStoredGrade(sp, userId, a.id)) };
          });
          // only a progress source may rescore a done day (guard: practice-guard.int.test.ts, "never rescores a done day")
          if (out[w.index]!.status === "created" && hasRole(a.source, "touchesProgress")) {
            const prev = firstCreated.get(day);
            if (!prev || createdAt < prev) firstCreated.set(day, createdAt);
          }
        } catch (err) {
          if (!isDataError(err)) throw err; // deadlock, connection loss...: the whole request is retried or fails
          console.error(`[attempts] item ${a.id} (${a.exerciseId}) rejected by the database:`, err);
          out[w.index] = { id: a.id, status: "rejected", reason: "invalid" };
        }
      }

      // progress rows in day order (a fixed lock order); a done day gets its score recomputed
      for (const day of [...firstCreated.keys()].sort((x, y) => x - y)) {
        await markInProgress(tx, userId, day, firstCreated.get(day)!);
        await refreshDoneScore(tx, userId, day);
      }
      return out as AttemptResult[];
    });
  }
}
