// HTTP implementation of SyncSink (docs/ARCHITECTURE.md section 5.1, "offline queue rules").
//
// Persistence (optional `store`, IndexedDB in the browser through getSyncSink; docs/ARCHITECTURE.md 5.1):
// - every item is written when it is queued and deleted when it leaves the queue (stored, duplicate, rejected, dropped,
//   settled). `getState().durable` is true only while the store works AND every queued item's write has finished;
// - at start-up the sink reads the store ONCE; nothing is sent until that read answers or 5 s pass. Rows that arrive later
//   are still applied, between two requests, ahead of what this session queued, skipping items this session already holds
//   or has sent. A completion is kept as data (kind, key, request); restored, nobody waits for it;
// - a record this version cannot read is skipped and LEFT on the device (another build may read it); only discardAll
//   (the learner's two-step discard on /settings) clears it;
// - a failing store never stops sending: logged once, the queue carries on in memory; any later success makes it durable
//   again (what was missed is written again, what it could not delete is deleted again);
// - discardAll makes everything started before it stale: a start-up read still pending, an answer or a failure of a
//   request in flight (no backoff is left behind);
// - two tabs share one store: each restores once and deletes only the records of items it held, so both may send the
//   same restored item (the server deduplicates) and neither deletes what the other queued later.
//
// Learners (docs/plans/login-plan.md F.2): a sink belongs to one learner (`learner`; null = nobody signed in on this page).
// Every record it writes carries that learner; at start-up it restores only that learner's records (a record with no
// learner, from a build before this rule, is the local learner's). Another learner's records are never sent, deleted or
// changed: they are only counted (`getState().others`) so the page can say they wait. Every request claims the sink's
// learner (`learner-claim`); the server answers 401 to a claim that is not the signed-in learner, and 401 pauses.
//
// Scheduling: one request in flight at a time, each with a timeout. Entries are strictly first in, first out.
// A pass takes the items of one kind (attempts, or vocabulary reviews) at the head of the queue (up to the batch size,
// 50 at most, never past a completion or an item of the other kind) and sends them as one batch; a completion at the head is posted on its own. A pass keeps going while requests
// succeed and stops on the first failure.
//
// How answers are handled (attempts / completion):
// - retry with exponential backoff: network error, timeout, 408, 429 (Retry-After seconds, capped), 5xx, a 200 whose
//   body is unusable (not JSON, results that do not line up with the batch, a completion body of the wrong shape).
//   Attempts and reviews are never dropped for an unusable 200: their data is safe here and the backoff is capped;
// - a completion alone gives up on unusable 200s (its end screen would wait forever): only after MAX_BAD_REPLIES in a
//   row for it (any other answer, a network error or a timeout starts the count again) AND at least BAD_REPLY_MIN_MS
//   since the first of that run, so a server restart does not trip it. It then settles rejected 400 and leaves the
//   queue. Asked again with the same key (the end screen does so once the queue is empty) it is sent once more and
//   settles rejected 400 at once if the answer is still unusable; a good answer or another completion clears that;
// - 401 / 403: keep everything and pause (no timer) until an `online` event or a new enqueue; a 401 says why in getState()
//   (`wrongLearner`, `signedOut`) until a request is accepted;
// - 413 on attempts: halve the batch; a single item that is still too large is dropped and logged;
// - other 4xx on attempts: drop the batch and log; on a completion: settle `rejected` (409 stays 409, others 400).
import {
  API,
  attemptInputSchema,
  completeCheckpointRequestSchema,
  completeLessonRequestSchema,
  completePracticeRequestSchema,
  type AttemptInput,
  type CompleteCheckpointRequest,
  type CompleteCheckpointResponse,
  type CompleteLessonRequest,
  type CompleteLessonResponse,
  type CompletePracticeRequest,
  type CompletePracticeResponse,
} from "@/lib/attempts/contract";
import {
  API_SRS,
  completeReviewRequestSchema,
  reviewInputSchema,
  type CompleteReviewRequest,
  type CompleteReviewResponse,
  type ReviewInput,
  type ReviewResult,
  type WireCardState,
} from "@/lib/srs/contract";
import { API_BONUS, learnBonusRequestSchema, type LearnBonusRequest, type LearnBonusResponse } from "@/lib/bonus/contract";
import {
  API_REWARDS,
  checkInRequestSchema,
  pieceRequestSchema,
  type CheckInRequest,
  type CheckInResponse,
  type PieceRequest,
  type PieceResponse,
} from "@/lib/rewards/contract";
import { apiFetch } from "@/lib/api-client/api-fetch";
import { LEARNER_CLAIM_HEADER, LOCAL_LEARNER, pageLearner, onPageLearnerChange, recordOwner, type QueueLearner } from "@/lib/api-client/learner";
import { createIdbQueueStore } from "./idb-store";
import type { CompletionKind, QueueRecord, QueueStore, StoredEntry } from "./queue-store";
import type { CompleteResult, SyncSink } from "./sink";

/** The part of `Response` the sink reads, so tests can fake it. */
type FetchResponse = { status: number; json(): Promise<unknown>; headers?: { get(name: string): string | null } };
export type SinkFetch = (
  url: string,
  init: { method: "POST"; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<FetchResponse>;
type Timers = { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(handle: unknown): void };

export type HttpSinkOptions = {
  fetch?: SinkFetch;
  timers?: Timers;
  /** Where the `online` event is heard; defaults to `window` when it exists. */
  eventTarget?: Pick<EventTarget, "addEventListener" | "removeEventListener"> | null;
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxBatch?: number;
  /** A request that has not answered after this long is aborted and treated as a network error. Default 15 s. */
  requestTimeoutMs?: number;
  /** The clock (ms) for how long a completion has been answered with unusable 200s, and the time a stored item was queued. Default Date.now. */
  now?: () => number;
  /** Keeps the queue between sessions (see the top of this file). None: the queue lives in memory only. */
  store?: QueueStore;
  /** How long the start-up read of the store may take before the sink gives up on the store. Default 5 s. */
  storeTimeoutMs?: number;
  /**
   * Whose queue this is (see the top of this file). Default: the local learner, the only one before login. null: nobody is
   * signed in on this page: nothing is sent or written, every stored record is someone else's.
   */
  learner?: QueueLearner | null;
};

/** Another learner's items waiting on this device (records this sink will never send). */
export type WaitingLearner = { id: string; name: string; count: number };

export type SinkStatus = "idle" | "sending" | "retrying" | "paused";
export type SinkState = {
  pending: number;
  pendingAttempts: number;
  pendingReviews: number;
  /** Completions of a vocabulary review session still queued (the UI names what is unsaved from the counts alone). */
  pendingReviewCompletions: number;
  /** Bonus-word batches (POST /api/bonus/learn) still queued. */
  pendingBonus: number;
  /** Check-ins (POST /api/rewards/check-in) still queued. Optional: a fake sink in a test may leave it out (= 0). */
  pendingCheckIns?: number;
  /** Jigsaw pieces (POST /api/rewards/pieces) still queued. Optional as above. */
  pendingPieces?: number;
  status: SinkStatus;
  /**
   * True while the queue is kept on this device (a store is set and has not failed): closing the app loses nothing, so the
   * UI does not warn before leaving. Missing or false: the queue is in memory only.
   */
  durable?: boolean;
  /** When the oldest item still waiting was first queued (ms; a restored item keeps its stored time). Null when empty. */
  oldestAt?: number | null;
  /**
   * Other learners' items waiting on this device, per learner in the order found (they are not in `pending` and this sink
   * never sends them). Counted at start-up, after each drain and on refreshWaiting(). The same array between reads until
   * it changes. Optional: a fake sink may leave it out (= none).
   */
  others?: readonly WaitingLearner[];
  /**
   * Records on this device that nobody will send: their learner cannot be read, or they are this learner's but this build
   * cannot read them. Kept (another build may read them), counted so a queue that never drains is never invisible.
   */
  unreadable?: number;
  /** The server refused this learner's items as another learner's (401 wrong_learner); false again once a request is accepted. */
  wrongLearner?: boolean;
  /**
   * The server said this page's session has ended (401 signed_out: expired, a new password, the learner removed, a sign-out
   * in another tab); false again once a request is accepted. The items stay queued (docs/plans/login-plan.md F.4, L.7).
   */
  signedOut?: boolean;
  /** The name of the learner this sink belongs to ("" when nobody is signed in on this page), for telling whose items wait. */
  learnerName?: string;
};

/** What became of one attempt that left the queue (onAttemptResult). */
export type AttemptOutcome = { id: string; status: "stored"; score: number | null } | { id: string; status: "rejected"; reason: string };

/** A SyncSink plus what a UI needs to show the wait ("กำลังรอสัญญาณ"). Not part of the SyncSink interface. */
export type HttpSink = SyncSink & {
  getState(): SinkState;
  /**
   * The server's answer for each review that is settled (docs/plans/vocab-review-plan.md 4.4 item 13): `created` / `duplicate`
   * with the card after that review, or `rejected` with the reason. Delivered once per review, in queue order, after the
   * item has left the queue; `id` is always the review's own id. A batch dropped without an answer (4xx, or 413 for one
   * item) delivers `rejected` / `invalid` for each of its reviews. Nothing is delivered for attempts or for reviews that stay queued.
   * Returns the unsubscribe function. A listener that throws is logged and does not affect the others or the queue.
   */
  onReviewResult(cb: (r: ReviewResult) => void): () => void;
  /**
   * The same for attempts (the weakness retest gives its verdict only for stored answers, docs/PROGRESS.md 3.1): `stored`
   * (created or duplicate, with the server's score when it sent one) or `rejected` with the reason; a batch dropped without
   * an answer delivers `rejected` / `invalid`. Nothing is delivered for attempts that stay queued.
   */
  onAttemptResult(cb: (r: AttemptOutcome) => void): () => void;
  /**
   * The cards of a batch of bonus words (docs/VOCABULARY.md 8): same FIFO rules as a completion, deduplicated in the queue
   * by the request id. Not part of SyncSink: only the bonus page uses it.
   */
  learnBonus(r: LearnBonusRequest): Promise<CompleteResult<LearnBonusResponse>>;
  /** The day's check-in (POST /api/rewards/check-in): same FIFO rules as a completion, deduplicated by the request id. */
  checkIn(r: CheckInRequest): Promise<CompleteResult<CheckInResponse>>;
  /** Buying one piece of the current word picture (POST /api/rewards/pieces): same rules; a 409 (no points, not the current picture, no picture) settles rejected. A piece stored in the old week shape fails the schema on load: skipped as unreadable (kept, never sent; no screen ever queued one). */
  buyPiece(r: PieceRequest): Promise<CompleteResult<PieceResponse>>;
  /**
   * Called once, when every item restored from the store at start-up has left the queue (the server answered for each),
   * so the page can re-read server-rendered data. Never called when nothing was restored. A listener added after that
   * moment is called once (asynchronously). Returns the unsubscribe function.
   */
  onRestoredSent(cb: () => void): () => void;
  /**
   * The learner's way out of a queue that never empties (/settings, after an explicit two-step confirm): drops every
   * queued item and deletes every record of THIS learner from the store (records this version cannot read included).
   * Another learner's records are never touched. A completion still waiting settles
   * `rejected` 400; attempts and reviews are delivered `rejected` / `invalid`. An answer to a request already in flight
   * is ignored. Nothing discarded is ever sent.
   */
  discardAll(): void;
  /**
   * The owner's way out for ANOTHER learner's records on this device (docs/plans/login-plan.md F.4, last row: that learner
   * was removed, so they can never be sent): deletes that learner's records from the store and counts again. Never this
   * page's own learner (use discardAll) and never an empty id. Only the owner's /settings card offers it.
   */
  discardOthers(learnerId: string): void;
  /** Reads the store again for `others` and `unreadable` (the settings card calls it when it mounts). Never rejects. */
  refreshWaiting(): Promise<void>;
  /** Removes the `online` listener and clears timers. */
  dispose(): void;
};

// A completion entry carries its own endpoint and response check, so lesson, practice and checkpoint share the queue rules.
// `key` dedups inside the queue (the endpoint plus day and session).
type CompleteEntry = {
  kind: "complete";
  completion: CompletionKind;
  url: string;
  key: string;
  req: CompleteLessonRequest | CompletePracticeRequest | CompleteCheckpointRequest | CompleteReviewRequest | LearnBonusRequest | CheckInRequest | PieceRequest;
  isResponse: (v: unknown) => boolean;
  settle: (r: CompleteResult<never>) => void;
  promise: Promise<CompleteResult<never>>;
};
type Entry = { kind: "attempt"; item: AttemptInput } | { kind: "review"; item: ReviewInput } | CompleteEntry;
type CompleteReq = CompleteEntry["req"];

/** A completion gives up after this many unusable 200 answers in a row ... */
const MAX_BAD_REPLIES = 3;
/** ... spanning at least this long from the first of them. */
const BAD_REPLY_MIN_MS = 2 * 60_000;

type Outcome = { next: "continue" } | { next: "retry"; afterMs?: number; badShape?: true } | { next: "pause" };

/** The settled items of a 200 answer as ReviewResults, with the review's own id (the server answers id null for an unreadable item). */
function settledReviews(results: { status?: unknown; card?: unknown; reason?: unknown }[], batch: { id: string }[]): ReviewResult[] {
  const out: ReviewResult[] = [];
  results.forEach((r, i) => {
    const id = batch[i].id;
    if ((r.status === "created" || r.status === "duplicate") && isObject(r.card)) out.push({ id, status: r.status, card: r.card as WireCardState });
    else if (r.status === "rejected") out.push({ id, status: "rejected", reason: r.reason === "unknown_word" || r.reason === "not_taught" ? r.reason : "invalid" });
  });
  return out;
}

/** The settled items of a 200 answer to POST /api/attempts as AttemptOutcomes, with the attempt's own id. */
function settledAttempts(results: { status?: unknown; score?: unknown; reason?: unknown }[], batch: { id: string }[]): AttemptOutcome[] {
  const out: AttemptOutcome[] = [];
  results.forEach((r, i) => {
    const id = batch[i].id;
    if (r.status === "created" || r.status === "duplicate") out.push({ id, status: "stored", score: typeof r.score === "number" ? r.score : null });
    else if (r.status === "rejected") out.push({ id, status: "rejected", reason: typeof r.reason === "string" ? r.reason : "invalid" });
  });
  return out;
}

const DROP_STATUSES = new Set(["created", "duplicate", "rejected"]);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isCompleteResponse = (v: unknown): v is CompleteLessonResponse =>
  isObject(v) && isObject(v.progress) && isObject(v.streak) && typeof v.currentDay === "number";
const isPracticeResponse = (v: unknown): v is CompletePracticeResponse =>
  isObject(v) && isObject(v.session) && isObject(v.streak) && typeof v.countedForStreak === "boolean" && !("progress" in v);

const isCheckpointResponse = (v: unknown): v is CompleteCheckpointResponse =>
  isObject(v) && isObject(v.result) && Array.isArray(v.result.skills) && isObject(v.streak) && !("progress" in v) && !("session" in v);

const isBonusResponse = (v: unknown): v is LearnBonusResponse =>
  isObject(v) && typeof v.level === "string" && typeof v.created === "number" && typeof v.learned === "number" && typeof v.total === "number";

const isTotals = (v: unknown) => isObject(v) && typeof v.balance === "number" && typeof v.lifetime === "number" && typeof v.level === "number";
const isCheckInResponse = (v: unknown): v is CheckInResponse =>
  isObject(v) && typeof v.localDate === "string" && typeof v.created === "boolean" && isTotals(v.rewards);
const isPieceResponse = (v: unknown): v is PieceResponse =>
  isObject(v) && (v.status === "created" || v.status === "duplicate") && typeof v.picture === "number" && typeof v.piece === "number" &&
  Array.isArray(v.piecesOpen) && isTotals(v.rewards);

const isReviewResponse = (v: unknown): v is CompleteReviewResponse =>
  isObject(v) && typeof v.sessionDate === "string" && typeof v.reviewed === "number" && typeof v.remainingDue === "number" && isObject(v.streak) && typeof v.countedForStreak === "boolean";

/** Each completion endpoint: its URL, queue key, response check and request schema (to read a stored one back). */
const COMPLETIONS: Record<CompletionKind, { url: string; key: (req: never) => string; isResponse: (v: unknown) => boolean; schema: { safeParse(v: unknown): { success: boolean } } }> = {
  lesson: { url: API.completeLesson, key: (c: CompleteLessonRequest) => `${API.completeLesson}|${c.day}|${c.sessionId}`, isResponse: isCompleteResponse, schema: completeLessonRequestSchema },
  practice: { url: API.completePractice, key: (c: CompletePracticeRequest) => `${API.completePractice}|${c.kind === "set" ? "set" : c.day}|${c.sessionId}`, isResponse: isPracticeResponse, schema: completePracticeRequestSchema },
  checkpoint: {
    url: API.completeCheckpoint, key: (c: CompleteCheckpointRequest) => `${API.completeCheckpoint}|${c.afterDay}|${c.sessionId}`,
    isResponse: isCheckpointResponse, schema: completeCheckpointRequestSchema,
  },
  review: { url: API_SRS.completeReview, key: (c: CompleteReviewRequest) => `${API_SRS.completeReview}|${c.sessionId}`, isResponse: isReviewResponse, schema: completeReviewRequestSchema },
  bonus: { url: API_BONUS.learn, key: (r: LearnBonusRequest) => `${API_BONUS.learn}|${r.id}`, isResponse: isBonusResponse, schema: learnBonusRequestSchema },
  checkin: { url: API_REWARDS.checkIn, key: (r: CheckInRequest) => `${API_REWARDS.checkIn}|${r.id}`, isResponse: isCheckInResponse, schema: checkInRequestSchema },
  piece: { url: API_REWARDS.pieces, key: (r: PieceRequest) => `${API_REWARDS.pieces}|${r.id}`, isResponse: isPieceResponse, schema: pieceRequestSchema },
};
const isCompletionKind = (v: unknown): v is CompletionKind => typeof v === "string" && Object.hasOwn(COMPLETIONS, v);

/** The store's key for an entry: the same item gets the same key in every tab. */
const recordId = (e: Entry): string => (e.kind === "complete" ? `complete|${e.key}` : `${e.kind}|${e.item.id}`);

/** A stored record read back, or null when it is not one this version can send (it is then skipped and kept: see the restore). */
function readRecord(key: string, value: unknown): { at: number; seq: number; entry: StoredEntry } | null {
  if (!isObject(value) || value.id !== key || typeof value.at !== "number" || typeof value.seq !== "number" || !isObject(value.entry)) return null;
  const e = value.entry;
  if (e.kind === "attempt" && attemptInputSchema.safeParse(e.item).success && key === `attempt|${(e.item as AttemptInput).id}`) {
    return { at: value.at, seq: value.seq, entry: { kind: "attempt", item: e.item as AttemptInput } };
  }
  if (e.kind === "review" && reviewInputSchema.safeParse(e.item).success && key === `review|${(e.item as ReviewInput).id}`) {
    return { at: value.at, seq: value.seq, entry: { kind: "review", item: e.item as ReviewInput } };
  }
  if (e.kind === "complete" && isCompletionKind(e.completion) && COMPLETIONS[e.completion].schema.safeParse(e.req).success) {
    const c = COMPLETIONS[e.completion];
    const req = e.req as CompleteReq;
    const k = c.key(req as never);
    if (key !== `complete|${k}`) return null;
    return { at: value.at, seq: value.seq, entry: { kind: "complete", completion: e.completion, key: k, req } };
  }
  return null;
}

const NO_OTHERS: readonly WaitingLearner[] = Object.freeze([]);

export function createHttpSink(options: HttpSinkOptions = {}): HttpSink {
  const doFetch: SinkFetch = options.fetch ?? ((url, init) => apiFetch(url, init));
  const learner: QueueLearner | null = options.learner === undefined ? LOCAL_LEARNER : options.learner;
  const timers: Timers = options.timers ?? {
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
  };
  const baseDelay = options.baseDelayMs ?? 1000;
  const maxDelay = options.maxDelayMs ?? 30_000;
  const requestTimeout = options.requestTimeoutMs ?? 15_000;
  const clock = options.now ?? (() => Date.now());
  const configuredBatch = Math.max(1, Math.min(options.maxBatch ?? 50, 50));
  const store = options.store ?? null;
  const storeTimeout = options.storeTimeoutMs ?? 5_000;

  const queue: Entry[] = [];
  const listeners = new Set<() => void>();
  const resultListeners = new Set<(r: ReviewResult) => void>();
  const deliver = (results: ReviewResult[]) => {
    for (const r of results) {
      for (const cb of [...resultListeners]) {
        try {
          cb(r);
        } catch (e) {
          console.error("review result listener threw", e);
        }
      }
    }
  };
  const attemptListeners = new Set<(r: AttemptOutcome) => void>();
  const deliverAttempts = (outcomes: AttemptOutcome[]) => {
    for (const r of outcomes) {
      for (const cb of [...attemptListeners]) {
        try {
          cb(r);
        } catch (e) {
          console.error("attempt result listener threw", e);
        }
      }
    }
  };
  const attemptsRejected = (items: (AttemptInput | ReviewInput)[]): AttemptOutcome[] => items.map((i) => ({ id: i.id, status: "rejected", reason: "invalid" }));
  const rejectedAll = (items: (AttemptInput | ReviewInput)[]): ReviewResult[] =>
    items.map((i) => ({ id: i.id, status: "rejected" as const, reason: "invalid" as const }));
  let batchSize = configuredBatch;
  let running = false;
  let paused = false;
  let disposed = false;
  let failures = 0;
  let timer: unknown = null;
  let loggedMismatch = false;
  // The current run of unusable 200s for the completion at the head (only the head is ever sent, so one run is enough;
  // flush clears it on any other outcome). `gaveUpKey`: the one completion given up last, so asking again fails fast.
  let badRun: { key: string; count: number; since: number } | null = null;
  let gaveUpKey: string | null = null;
  let lastStatus: SinkStatus = "idle";
  // Persistence. `ready`: the start-up read of the store is over, answered or given up (always true without a store);
  // nothing is sent before.
  let ready = store === null;
  // The last store call worked. A failure turns it off (logged once per sink); any later success turns it on again.
  let storeOk = store !== null;
  let loggedStoreFailure = false;
  let seq = 0;
  /** When each entry was first queued (a restored one keeps its stored time): queue order on disk, and `oldestAt`. */
  const queuedAt = new WeakMap<Entry, { at: number; seq: number }>();
  /** Queued entries whose record is not known to be on disk yet (its write is pending, or failed). */
  const unsaved = new Set<Entry>();
  const writing = new Set<Entry>();
  /** Record ids of every item this session has queued: a late read of the store must not bring back one already sent. */
  const handled = new Set<string>();
  /** Records of items that left the queue but whose delete failed: deleted again once the store works. */
  const failedRemovals = new Set<string>();
  // Bumped by discardAll: an answer to a request sent before it must not touch the queue.
  let epoch = 0;
  // Entries read from the store, waiting to be put in front of the queue between two requests (a late read included).
  let restoredPending: Entry[] | null = null;
  // Entries that came from the store and are still queued; when the last one leaves, restoredListeners run once.
  const restoredWaiting = new Set<Entry>();
  let restoredAny = false;
  let restoredSent = false;
  const restoredListeners = new Set<() => void>();
  let lastDurable = store !== null;
  let others: readonly WaitingLearner[] = NO_OTHERS;
  let unreadableCount = 0;
  let wrongLearner = false;
  let signedOut = false;
  /** Why the server last refused this learner's items with 401 (null: it did not, or it accepted one since). */
  const setRefusal = (why: "wrong_learner" | "signed_out" | null) => {
    if (wrongLearner === (why === "wrong_learner") && signedOut === (why === "signed_out")) return;
    wrongLearner = why === "wrong_learner";
    signedOut = why === "signed_out";
    notify();
  };
  const setWrongLearner = (v: boolean) => setRefusal(v ? "wrong_learner" : null);
  /**
   * 401 / 403: pause. A 401 says (the body) whether it was a wrong_learner refusal (the settings card) or the session ended
   * (signed_out: the signed-out bar of UnsavedNote); any other 401 is neither. A 403 (the IP filter) changes neither.
   */
  const pauseFor = async (res: FetchResponse): Promise<Outcome> => {
    if (res.status === 401) {
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        // no readable body: neither refusal
      }
      const error = isObject(body) ? body.error : undefined;
      setRefusal(error === "wrong_learner" || error === "signed_out" ? error : null);
    }
    return { next: "pause" };
  };

  /**
   * Splits what the store holds: this learner's rows (to restore), other learners' (counted per learner) and rows nobody
   * will send (learner unreadable, or this learner's but unreadable by this build). Sets `others` and `unreadable`.
   */
  const tally = (rows: unknown): { mine: { key: string; value: unknown }[]; nobodys: string[]; unreadableMine: string[] } => {
    const mine: { key: string; value: unknown }[] = [];
    const counted = new Map<string, WaitingLearner>();
    const nobodys: string[] = [];
    const unreadableMine: string[] = [];
    for (const row of Array.isArray(rows) ? (rows as unknown[]) : []) {
      const key = isObject(row) && typeof row.key === "string" ? row.key : null;
      const owner = isObject(row) ? recordOwner(row.value) : null;
      if (owner !== null && learner !== null && owner.id === learner.id) {
        if (key !== null && readRecord(key, (row as { value: unknown }).value)) mine.push({ key, value: (row as { value: unknown }).value });
        else unreadableMine.push(key ?? "?");
      } else if (owner !== null) {
        const w = counted.get(owner.id);
        counted.set(owner.id, { id: owner.id, name: w?.name || owner.name, count: (w?.count ?? 0) + 1 });
      } else nobodys.push(key ?? "?");
    }
    const nextOthers = counted.size > 0 ? Object.freeze([...counted.values()]) : NO_OTHERS;
    const nextUnreadable = nobodys.length + unreadableMine.length;
    if (JSON.stringify(nextOthers) !== JSON.stringify(others) || nextUnreadable !== unreadableCount) {
      others = JSON.stringify(nextOthers) === JSON.stringify(others) ? others : nextOthers;
      unreadableCount = nextUnreadable;
      notify();
    }
    return { mine, nobodys, unreadableMine };
  };
  let refreshing: Promise<void> | null = null;
  let refreshAgain = false;
  /** Reads the store again for the counts only (never restores, never touches a record). Never rejects. */
  const refreshWaiting = (): Promise<void> => {
    if (store === null) return Promise.resolve();
    if (refreshing) {
      refreshAgain = true;
      return refreshing;
    }
    refreshing = (async () => {
      do {
        refreshAgain = false;
        try {
          tally(await store.load());
        } catch {
          // the store is not working: the counts stay as they were
        }
      } while (refreshAgain && !disposed);
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  };

  /** Kept on this device: the store works and every queued item's write has finished. */
  const durable = () => store !== null && storeOk && unsaved.size === 0;
  const storeFailure = (e: unknown) => {
    storeOk = false;
    if (!loggedStoreFailure) {
      loggedStoreFailure = true;
      console.error("offline queue: the store on this device does not work; keeping the queue in memory only", e);
    }
    touch();
  };
  const storeSuccess = () => {
    if (storeOk) return;
    storeOk = true;
    for (const e of [...unsaved]) if (!writing.has(e)) persist(e); // rewrite what was missed while it failed
    for (const key of [...failedRemovals]) removeRecord(key); // and delete what it could not delete
    touch();
  };
  /** Calls the store; never throws, never rejects. */
  const withStore = (op: (s: QueueStore) => Promise<unknown>, done?: (ok: boolean) => void) => {
    if (store === null) return;
    let p: Promise<unknown>;
    try {
      p = op(store);
    } catch (e) {
      p = Promise.reject(e);
    }
    p.then(
      () => {
        done?.(true);
        storeSuccess();
        touch();
      },
      (e: unknown) => {
        done?.(false);
        storeFailure(e);
      },
    );
  };
  const meta = (e: Entry) => {
    let m = queuedAt.get(e);
    if (!m) queuedAt.set(e, (m = { at: clock(), seq: seq++ }));
    return m;
  };
  const persist = (e: Entry) => {
    const { at, seq: n } = meta(e);
    if (store === null || learner === null) return; // nobody signed in: nothing is written for anyone
    handled.add(recordId(e));
    const entry: StoredEntry = e.kind === "complete" ? { kind: "complete", completion: e.completion, key: e.key, req: e.req } : e.kind === "attempt" ? { kind: "attempt", item: e.item } : { kind: "review", item: e.item };
    const record: QueueRecord = { id: recordId(e), at, seq: n, learner: { id: learner.id, name: learner.name }, entry };
    unsaved.add(e);
    writing.add(e);
    withStore(
      (s) => s.put(record),
      (ok) => {
        writing.delete(e);
        if (ok) unsaved.delete(e);
      },
    );
  };
  function removeRecord(key: string) {
    withStore(
      (s) => s.remove(key),
      (ok) => void (ok ? failedRemovals.delete(key) : failedRemovals.add(key)),
    );
  }
  /** Entries that left the queue: delete their records, and see whether the restored ones have all gone. */
  const forget = (gone: Entry[]) => {
    for (const e of gone) {
      unsaved.delete(e);
      removeRecord(recordId(e));
      restoredWaiting.delete(e);
    }
  };
  /** Puts what was read from the store in front of the queue. Only between requests (never while one is in flight). */
  const applyRestored = (betweenRequests = false): boolean => {
    if (restoredPending === null || (running && !betweenRequests)) return false;
    const held = new Set(queue.map(recordId));
    const entries = restoredPending.filter((e) => {
      const id = recordId(e);
      // queued (or already sent) in this session: that entry deletes the record when it leaves
      if (held.has(id) || handled.has(id) || failedRemovals.has(id)) return false;
      held.add(id);
      return true;
    });
    restoredPending = null;
    for (const e of entries) {
      restoredWaiting.add(e);
      handled.add(recordId(e));
    }
    if (entries.length > 0) restoredAny = true;
    queue.unshift(...entries);
    notify();
    return entries.length > 0;
  };

  const status = (): SinkStatus => (running ? "sending" : paused ? "paused" : timer !== null ? "retrying" : "idle");

  const notify = () => {
    lastStatus = status();
    lastDurable = durable();
    for (const cb of [...listeners]) {
      try {
        cb();
      } catch (e) {
        console.error("sync sink subscriber threw", e);
      }
    }
  };
  /** Notifies when only the status changed. */
  const touch = () => {
    if (status() !== lastStatus || durable() !== lastDurable) notify();
  };
  /** Runs the restored-sent listeners once, after the last restored entry has left the queue. */
  const checkRestored = () => {
    if (restoredSent || !ready || restoredWaiting.size > 0 || !restoredAny) return;
    restoredSent = true;
    for (const cb of [...restoredListeners]) {
      try {
        cb();
      } catch (e) {
        console.error("restored-sent listener threw", e);
      }
    }
  };

  // the learner every item of this sink was recorded for (only that learner's items are ever sent)
  const claimHeaders: Record<string, string> = { "content-type": "application/json", ...(learner !== null ? { [LEARNER_CLAIM_HEADER]: learner.id } : {}) };

  async function request(url: string, body: unknown): Promise<FetchResponse> {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    let handle: unknown;
    const timeout = new Promise<never>((_, reject) => {
      handle = timers.setTimeout(() => {
        controller?.abort();
        reject(new Error("request timed out"));
      }, requestTimeout);
    });
    try {
      return await Promise.race([
        doFetch(url, { method: "POST", headers: claimHeaders, body: JSON.stringify(body), signal: controller?.signal }),
        timeout,
      ]);
    } finally {
      timers.clearTimeout(handle);
    }
  }

  const clearTimer = () => {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
  };

  const scheduleRetry = (afterMs?: number) => {
    if (disposed) return;
    failures += 1;
    clearTimer();
    const delay = afterMs ?? Math.min(maxDelay, baseDelay * 2 ** (failures - 1));
    timer = timers.setTimeout(() => {
      timer = null;
      void flush();
    }, delay);
  };

  const retryAfterMs = (res: FetchResponse): number | undefined => {
    const v = res.headers?.get("retry-after");
    const seconds = v == null ? NaN : Number(v);
    return Number.isFinite(seconds) && seconds >= 0 ? Math.min(maxDelay, seconds * 1000) : undefined;
  };

  const dropHead = (n: number) => {
    forget(queue.splice(0, n));
    notify();
  };

  /** One request for the head of the queue. */
  async function step(): Promise<Outcome> {
    const head = queue[0];
    const gen = epoch;
    // discardAll ran while this request was out: its answer no longer concerns the queue
    const stale: Outcome = { next: "continue" };
    if (head.kind === "complete") {
      const res = await request(head.url, head.req);
      if (gen !== epoch) return stale;
      if (res.status === 200) {
        setWrongLearner(false);
        const response = await res.json();
        if (gen !== epoch) return stale;
        if (!head.isResponse(response)) {
          const at = clock();
          const run = badRun?.key === head.key ? badRun : { key: head.key, count: 0, since: at };
          run.count += 1;
          badRun = run;
          const giveUp = gaveUpKey === head.key || (run.count >= MAX_BAD_REPLIES && at - run.since >= BAD_REPLY_MIN_MS);
          if (!giveUp) return { next: "retry", badShape: true };
          console.error(`POST ${head.url} kept answering 200 with an unusable body; giving up this completion`);
          badRun = null;
          gaveUpKey = head.key;
          dropHead(1);
          head.settle({ status: "rejected", code: 400 });
          return { next: "continue" };
        }
        if (gaveUpKey === head.key) gaveUpKey = null;
        dropHead(1);
        head.settle({ status: "done", response: response as never });
        return { next: "continue" };
      }
      if (res.status === 401 || res.status === 403) return pauseFor(res);
      if (res.status === 408 || res.status === 429 || res.status >= 500) return { next: "retry", afterMs: retryAfterMs(res) };
      if (res.status >= 400 && res.status < 500) {
        let error: string | undefined;
        try {
          const body = await res.json();
          if (isObject(body) && typeof body.error === "string") error = body.error;
        } catch {
          // no readable body: the status is enough
        }
        if (gen !== epoch) return stale;
        dropHead(1);
        head.settle({ status: "rejected", code: res.status === 409 ? 409 : 400, ...(error ? { error } : {}) });
        return { next: "continue" };
      }
      return { next: "retry" };
    }

    const kind = head.kind;
    const url = kind === "attempt" ? API.attempts : API_SRS.reviews;
    const batch: (AttemptInput | ReviewInput)[] = [];
    for (const e of queue) {
      if (e.kind !== kind || batch.length >= batchSize) break;
      batch.push(e.item);
    }
    const res = await request(url, kind === "attempt" ? { attempts: batch } : { reviews: batch });
    if (gen !== epoch) return stale;

    if (res.status === 200) {
      setWrongLearner(false);
      const body = await res.json();
      if (gen !== epoch) return stale;
      const results = isObject(body) ? body.results : undefined;
      const aligned =
        Array.isArray(results) &&
        results.length === batch.length &&
        results.every((r, i) => isObject(r) && (r.id == null || r.id === batch[i].id));
      if (!aligned) {
        if (!loggedMismatch) {
          loggedMismatch = true;
          console.error(`POST ${url} answered 200 but the results do not match the batch; keeping all items`);
        }
        return { next: "retry" };
      }
      const answered = (results as { status?: unknown }[]).map((r) => DROP_STATUSES.has(String(r.status)));
      const sent = queue.splice(0, batch.length);
      const kept = sent.filter((_, i) => !answered[i]);
      forget(sent.filter((_, i) => answered[i]));
      queue.unshift(...kept);
      notify();
      if (kind === "review") deliver(settledReviews(results as { status?: unknown; card?: unknown; reason?: unknown }[], batch));
      else deliverAttempts(settledAttempts(results as { status?: unknown; score?: unknown; reason?: unknown }[], batch));
      return kept.length === 0 ? { next: "continue" } : { next: "retry" };
    }
    if (res.status === 401 || res.status === 403) return pauseFor(res);
    if (res.status === 413) {
      if (batch.length > 1) {
        batchSize = Math.max(1, Math.floor(batch.length / 2));
        return { next: "continue" };
      }
      console.error(`POST ${url} answered 413 for a single item; dropping it`, batch[0].id);
      dropHead(1);
      if (kind === "review") deliver(rejectedAll(batch));
      else deliverAttempts(attemptsRejected(batch));
      return { next: "continue" };
    }
    if (res.status === 408 || res.status === 429 || res.status >= 500) return { next: "retry", afterMs: retryAfterMs(res) };
    if (res.status >= 400 && res.status < 500) {
      console.error(`POST ${url} answered ${res.status}; dropping the batch`, batch.map((a) => a.id));
      dropHead(batch.length);
      if (kind === "review") deliver(rejectedAll(batch));
      else deliverAttempts(attemptsRejected(batch));
      return { next: "continue" };
    }
    return { next: "retry" };
  }

  async function flush(): Promise<void> {
    if (learner === null) {
      // nobody signed in on this page: nothing is sent; a completion stops waiting
      for (const e of queue) if (e.kind === "complete") e.settle({ status: "queued" });
      return;
    }
    if (running || disposed || !ready) return;
    running = true;
    let answered = false;
    touch();
    try {
      while (!disposed) {
        applyRestored(true); // a late read of the store goes in between two requests
        if (queue.length === 0) break;
        let outcome: Outcome;
        const gen = epoch;
        try {
          outcome = await step();
        } catch {
          // network error, timeout, unreadable body; for work discardAll dropped meanwhile, no backoff
          outcome = gen !== epoch ? { next: "continue" } : { next: "retry" };
        }
        if (!(outcome.next === "retry" && outcome.badShape)) badRun = null;
        if (outcome.next === "continue") {
          failures = 0;
          answered = true;
          continue;
        }
        if (outcome.next === "pause") paused = true;
        else scheduleRetry(outcome.afterMs);
        break;
      }
    } finally {
      running = false;
      applyRestored(); // rows that arrived during the last request of a pass that stopped: sent with the retry
      // a completion that was not sent in this pass is queued; its caller stops waiting
      for (const e of queue) if (e.kind === "complete") e.settle({ status: "queued" });
      touch();
      checkRestored();
      if (answered && queue.length === 0) void refreshWaiting(); // drained: another tab may have added or sent some meanwhile
    }
  }

  const resume = () => {
    paused = false;
  };
  const start = () => void Promise.resolve().then(() => (timer === null && !paused ? flush() : undefined));

  const onOnline = () => {
    resume();
    clearTimer();
    void flush();
  };
  const target = options.eventTarget === undefined ? (typeof window !== "undefined" ? window : null) : options.eventTarget;
  target?.addEventListener("online", onOnline);

  /** A completion entry with its promise; `settle` resolves it (a restored one has nobody waiting). */
  function completeEntry(completion: CompletionKind, req: CompleteReq): CompleteEntry {
    const c = COMPLETIONS[completion];
    let settle!: (r: CompleteResult<never>) => void;
    const promise = new Promise<CompleteResult<never>>((resolve) => {
      settle = resolve;
    });
    return { kind: "complete", completion, url: c.url, key: c.key(req as never), req, isResponse: c.isResponse, settle, promise };
  }

  function enqueueComplete(completion: CompletionKind, req: CompleteReq): Promise<CompleteResult<never>> {
    const key = COMPLETIONS[completion].key(req as never);
    const existing = queue.find((e): e is CompleteEntry => e.kind === "complete" && e.key === key);
    if (existing) return existing.promise;
    if (gaveUpKey !== key) gaveUpKey = null;
    const entry = completeEntry(completion, req);
    resume();
    queue.push(entry);
    persist(entry);
    notify();
    // one flush attempt now, even if a backoff timer is waiting
    void Promise.resolve().then(() => {
      clearTimer();
      return flush();
    });
    return entry.promise;
  }

  // Start-up: read what an earlier session left, ONCE (see the top of this file).
  if (store !== null) {
    let done = false;
    let handle: unknown = null;
    const finish = (): boolean => {
      if (done) return false;
      done = true;
      if (handle !== null) timers.clearTimeout(handle);
      ready = true;
      return true;
    };
    const giveUp = (e: unknown) => {
      if (!finish()) return;
      storeFailure(e);
      void flush();
    };
    handle = timers.setTimeout(() => {
      handle = null;
      giveUp(new Error(`the store did not answer within ${storeTimeout} ms`));
    }, storeTimeout);
    const loadEpoch = epoch; // a discard before the read answers makes its rows stale
    let loading: Promise<{ key: string; value: unknown }[]>;
    try {
      loading = store.load();
    } catch (e) {
      loading = Promise.reject(e);
    }
    loading.then((rows) => {
      // whose each record is: only this learner's are restored; the others are counted, never touched
      const { mine, nobodys, unreadableMine } = tally(rows);
      if (nobodys.length > 0) console.error(`offline queue: skipped ${nobodys.length} record(s) whose learner cannot be read (kept on the device)`, nobodys);
      if (unreadableMine.length > 0) {
        // NOT deleted: a newer (or older) build may read them; only discardAll clears them
        console.error(`offline queue: skipped ${unreadableMine.length} record(s) this version cannot read (kept on the device)`, unreadableMine);
      }
      if (epoch !== loadEpoch) {
        // read before the learner discarded the queue: those items are gone, never bring them back
        finish();
        void flush();
        return;
      }
      // answered in time, or late (after giveUp): applied either way, ahead of what this session queued
      const read = mine.flatMap((row) => readRecord(row.key, row.value) ?? []);
      read.sort((a, b) => a.at - b.at || a.seq - b.seq);
      const entries = read.map(({ at, seq: n, entry }) => {
        const e: Entry = entry.kind === "complete" ? completeEntry(entry.completion, entry.req) : entry;
        queuedAt.set(e, { at, seq: n });
        return e;
      });
      restoredPending = [...(restoredPending ?? []), ...entries];
      finish();
      storeSuccess(); // a store that timed out but answered after all works again
      applyRestored();
      void flush();
    }, giveUp);
  }

  return {
    sendAttempt(a) {
      try {
        if (queue.some((e) => e.kind === "attempt" && e.item.id === a.id)) return;
        resume();
        const entry: Entry = { kind: "attempt", item: a };
        queue.push(entry);
        persist(entry);
        notify();
        start();
      } catch (e) {
        console.error("sendAttempt failed", e);
      }
    },
    sendReview(r) {
      try {
        if (queue.some((e) => e.kind === "review" && e.item.id === r.id)) return;
        resume();
        const entry: Entry = { kind: "review", item: r };
        queue.push(entry);
        persist(entry);
        notify();
        start();
      } catch (e) {
        console.error("sendReview failed", e);
      }
    },
    completeReview: (c) => enqueueComplete("review", c) as Promise<CompleteResult<CompleteReviewResponse>>,
    completeLesson: (c) => enqueueComplete("lesson", c) as Promise<CompleteResult>,
    completePractice: (c) => enqueueComplete("practice", c) as Promise<CompleteResult<CompletePracticeResponse>>,
    completeCheckpoint: (c) => enqueueComplete("checkpoint", c) as Promise<CompleteResult<CompleteCheckpointResponse>>,
    learnBonus: (r) => enqueueComplete("bonus", r) as Promise<CompleteResult<LearnBonusResponse>>,
    checkIn: (r) => enqueueComplete("checkin", r) as Promise<CompleteResult<CheckInResponse>>,
    buyPiece: (r) => enqueueComplete("piece", r) as Promise<CompleteResult<PieceResponse>>,
    /** Attempts plus completions still queued. */
    pendingCount: () => queue.length,
    getState: () => ({
      pending: queue.length,
      pendingAttempts: queue.filter((e) => e.kind === "attempt").length,
      pendingReviews: queue.filter((e) => e.kind === "review").length,
      pendingReviewCompletions: queue.filter((e) => e.kind === "complete" && e.url === API_SRS.completeReview).length,
      pendingBonus: queue.filter((e) => e.kind === "complete" && e.url === API_BONUS.learn).length,
      pendingCheckIns: queue.filter((e) => e.kind === "complete" && e.url === API_REWARDS.checkIn).length,
      pendingPieces: queue.filter((e) => e.kind === "complete" && e.url === API_REWARDS.pieces).length,
      status: status(),
      others,
      unreadable: unreadableCount,
      wrongLearner,
      signedOut,
      learnerName: learner?.name ?? "",
      oldestAt: queue.reduce<number | null>((min, e) => {
        const at = queuedAt.get(e)?.at ?? null;
        return at === null ? min : min === null ? at : Math.min(min, at);
      }, null),
      // only with a store: a sink without one reports exactly what it always did (missing = not durable)
      ...(store !== null ? { durable: durable() } : {}),
    }),
    discardAll() {
      epoch += 1;
      const gone = queue.splice(0);
      for (const e of gone) {
        unsaved.delete(e);
        restoredWaiting.delete(e);
      }
      restoredPending = null;
      restoredSent = true; // nothing restored will be answered now: no refresh for it
      clearTimer();
      failures = 0;
      paused = false;
      badRun = null;
      gaveUpKey = null;
      batchSize = configuredBatch;
      failedRemovals.clear();
      // this learner's records only, never another's; then the counts (this learner's unreadable ones are gone)
      if (learner !== null) withStore((st) => st.clearLearner(learner.id), () => void refreshWaiting());
      setWrongLearner(false);
      notify();
      for (const e of gone) if (e.kind === "complete") e.settle({ status: "rejected", code: 400 });
      const items = gone.flatMap((e) => (e.kind === "attempt" || e.kind === "review" ? [e] : []));
      deliverAttempts(attemptsRejected(items.filter((e) => e.kind === "attempt").map((e) => e.item)));
      deliver(rejectedAll(items.filter((e) => e.kind === "review").map((e) => e.item)));
    },
    discardOthers(learnerId) {
      if (learner === null || learnerId === "" || learnerId === learner.id) return;
      withStore((st) => st.clearLearner(learnerId), () => void refreshWaiting());
    },
    refreshWaiting,
    onRestoredSent(cb) {
      restoredListeners.add(cb);
      if (restoredSent) {
        void Promise.resolve().then(() => {
          if (!restoredListeners.has(cb)) return;
          try {
            cb();
          } catch (e) {
            console.error("restored-sent listener threw", e);
          }
        });
      }
      return () => void restoredListeners.delete(cb);
    },
    onReviewResult(cb) {
      resultListeners.add(cb);
      return () => void resultListeners.delete(cb);
    },
    onAttemptResult(cb) {
      attemptListeners.add(cb);
      return () => void attemptListeners.delete(cb);
    },
    subscribe(cb) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    dispose() {
      disposed = true;
      target?.removeEventListener("online", onOnline);
      clearTimer();
      touch();
    },
  };
}

let shared: HttpSink | null = null;
let watchingLearner = false;

/**
 * The one queue the whole app shares, so FIFO holds across day pages. Created on first use, so importing this
 * module during SSR touches no `window`. In a browser with IndexedDB it is kept on the device (idb-store.ts); the root
 * layout's OfflineQueue creates it on every page so a queue left by an earlier session is sent whichever page opens first.
 * It belongs to the page's learner (bound by OfflineQueue before the page renders). Login and logout are full page loads,
 * so that never changes under a living page; if it did, the old learner's sink is retired and the next call makes a new one.
 */
export function getSyncSink(): HttpSink {
  if (!watchingLearner) {
    watchingLearner = true;
    onPageLearnerChange(() => {
      shared?.dispose();
      shared = null;
    });
  }
  shared ??= createHttpSink({ store: browserStore(), learner: pageLearner() });
  return shared;
}

/** IndexedDB when this browser has it; merely reading `indexedDB` can throw (SecurityError) in some contexts. */
function browserStore(): QueueStore | undefined {
  try {
    return typeof indexedDB === "undefined" ? undefined : createIdbQueueStore(indexedDB);
  } catch {
    return undefined;
  }
}
