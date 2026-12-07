// HTTP implementation of SyncSink (docs/ARCHITECTURE.md section 5.1, "offline queue rules").
//
// Persistence (optional `store`, IndexedDB in the browser through getSyncSink): every item is written when it is queued and
// deleted when it leaves the queue (stored, duplicate, rejected, dropped, settled). At start-up, ONCE, the sink reads what an
// earlier session left and puts it in front of anything queued meanwhile, in the order it was queued; nothing is sent until
// that read is done (or has failed or timed out). A completion is kept as data (kind, key, request); restored, nobody waits
// for it, it is just sent. A store that fails never stops sending: logged once, the queue carries on in memory and
// `getState().durable` turns false. Two tabs share one store: each restores once and deletes only the records of items it
// held, so both may send the same restored item (the server deduplicates) and neither deletes what the other queued later.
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
// - 401 / 403: keep everything and pause (no timer) until an `online` event or a new enqueue;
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
};

export type SinkStatus = "idle" | "sending" | "retrying" | "paused";
export type SinkState = {
  pending: number;
  pendingAttempts: number;
  pendingReviews: number;
  /** Completions of a vocabulary review session still queued (the UI names what is unsaved from the counts alone). */
  pendingReviewCompletions: number;
  /** Bonus-word batches (POST /api/bonus/learn) still queued. */
  pendingBonus: number;
  status: SinkStatus;
  /**
   * True while the queue is kept on this device (a store is set and has not failed): closing the app loses nothing, so the
   * UI does not warn before leaving. Missing or false: the queue is in memory only.
   */
  durable?: boolean;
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
  /**
   * Called once, when every item restored from the store at start-up has left the queue (the server answered for each),
   * so the page can re-read server-rendered data. Never called when nothing was restored. A listener added after that
   * moment is called once (asynchronously). Returns the unsubscribe function.
   */
  onRestoredSent(cb: () => void): () => void;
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
  req: CompleteLessonRequest | CompletePracticeRequest | CompleteCheckpointRequest | CompleteReviewRequest | LearnBonusRequest;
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

const isReviewResponse = (v: unknown): v is CompleteReviewResponse =>
  isObject(v) && typeof v.sessionDate === "string" && typeof v.reviewed === "number" && typeof v.remainingDue === "number" && isObject(v.streak) && typeof v.countedForStreak === "boolean";

/** Each completion endpoint: its URL, queue key, response check and request schema (to read a stored one back). */
const COMPLETIONS: Record<CompletionKind, { url: string; key: (req: never) => string; isResponse: (v: unknown) => boolean; schema: { safeParse(v: unknown): { success: boolean } } }> = {
  lesson: { url: API.completeLesson, key: (c: CompleteLessonRequest) => `${API.completeLesson}|${c.day}|${c.sessionId}`, isResponse: isCompleteResponse, schema: completeLessonRequestSchema },
  practice: { url: API.completePractice, key: (c: CompletePracticeRequest) => `${API.completePractice}|${c.day}|${c.sessionId}`, isResponse: isPracticeResponse, schema: completePracticeRequestSchema },
  checkpoint: {
    url: API.completeCheckpoint, key: (c: CompleteCheckpointRequest) => `${API.completeCheckpoint}|${c.afterDay}|${c.sessionId}`,
    isResponse: isCheckpointResponse, schema: completeCheckpointRequestSchema,
  },
  review: { url: API_SRS.completeReview, key: (c: CompleteReviewRequest) => `${API_SRS.completeReview}|${c.sessionId}`, isResponse: isReviewResponse, schema: completeReviewRequestSchema },
  bonus: { url: API_BONUS.learn, key: (r: LearnBonusRequest) => `${API_BONUS.learn}|${r.id}`, isResponse: isBonusResponse, schema: learnBonusRequestSchema },
};
const isCompletionKind = (v: unknown): v is CompletionKind => typeof v === "string" && Object.hasOwn(COMPLETIONS, v);

/** The store's key for an entry: the same item gets the same key in every tab. */
const recordId = (e: Entry): string => (e.kind === "complete" ? `complete|${e.key}` : `${e.kind}|${e.item.id}`);

/** A stored record read back, or null when it is not one this version can send (it is then deleted). */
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

export function createHttpSink(options: HttpSinkOptions = {}): HttpSink {
  const doFetch: SinkFetch = options.fetch ?? ((url, init) => globalThis.fetch(url, init));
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
  // Persistence. `ready`: the start-up read of the store is over (always true without a store); nothing is sent before.
  let ready = store === null;
  let storeFailed = false;
  let seq = 0;
  // Entries that came from the store at start-up and are still queued; when the last one leaves, restoredListeners run once.
  const restoredWaiting = new Set<Entry>();
  let restoredSent = false;
  const restoredListeners = new Set<() => void>();
  let lastDurable = store !== null;

  const durable = () => store !== null && !storeFailed;
  const storeFailure = (e: unknown) => {
    if (storeFailed) return;
    storeFailed = true;
    console.error("offline queue: the store on this device does not work; keeping the queue in memory only", e);
    notify();
  };
  /** Calls the store, never throws, never rejects. */
  const withStore = (op: (s: QueueStore) => Promise<unknown>) => {
    if (store === null) return;
    try {
      void op(store).catch(storeFailure);
    } catch (e) {
      storeFailure(e);
    }
  };
  const persist = (e: Entry) => {
    const entry: StoredEntry = e.kind === "complete" ? { kind: "complete", completion: e.completion, key: e.key, req: e.req } : e.kind === "attempt" ? { kind: "attempt", item: e.item } : { kind: "review", item: e.item };
    const record: QueueRecord = { id: recordId(e), at: clock(), seq: seq++, entry };
    withStore((s) => s.put(record));
  };
  /** Entries that left the queue: delete their records, and see whether the restored ones have all gone. */
  const forget = (gone: Entry[]) => {
    for (const e of gone) {
      withStore((s) => s.remove(recordId(e)));
      restoredWaiting.delete(e);
    }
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
  let restoredAny = false;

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
        doFetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: controller?.signal }),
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
    if (head.kind === "complete") {
      const res = await request(head.url, head.req);
      if (res.status === 200) {
        const response = await res.json();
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
      if (res.status === 401 || res.status === 403) return { next: "pause" };
      if (res.status === 408 || res.status === 429 || res.status >= 500) return { next: "retry", afterMs: retryAfterMs(res) };
      if (res.status >= 400 && res.status < 500) {
        let error: string | undefined;
        try {
          const body = await res.json();
          if (isObject(body) && typeof body.error === "string") error = body.error;
        } catch {
          // no readable body: the status is enough
        }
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

    if (res.status === 200) {
      const body = await res.json();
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
    if (res.status === 401 || res.status === 403) return { next: "pause" };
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
    if (running || disposed || !ready) return;
    running = true;
    touch();
    try {
      while (queue.length > 0 && !disposed) {
        let outcome: Outcome;
        try {
          outcome = await step();
        } catch {
          outcome = { next: "retry" }; // network error, timeout, unreadable body
        }
        if (!(outcome.next === "retry" && outcome.badShape)) badRun = null;
        if (outcome.next === "continue") {
          failures = 0;
          continue;
        }
        if (outcome.next === "pause") paused = true;
        else scheduleRetry(outcome.afterMs);
        break;
      }
    } finally {
      running = false;
      // a completion that was not sent in this pass is queued; its caller stops waiting
      for (const e of queue) if (e.kind === "complete") e.settle({ status: "queued" });
      touch();
      checkRestored();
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
    let loading: Promise<{ key: string; value: unknown }[]>;
    try {
      loading = store.load();
    } catch (e) {
      loading = Promise.reject(e);
    }
    loading.then((rows) => {
      if (done) return; // too late: those records stay for the next start
      const read: { at: number; seq: number; entry: StoredEntry }[] = [];
      const unreadable: string[] = [];
      for (const row of Array.isArray(rows) ? rows : []) {
        const r = isObject(row) && typeof row.key === "string" ? readRecord(row.key, row.value) : null;
        if (r) read.push(r);
        else if (isObject(row) && typeof row.key === "string") unreadable.push(row.key);
      }
      if (unreadable.length > 0) {
        console.error(`offline queue: skipped and deleted ${unreadable.length} record(s) this version cannot read`, unreadable);
        for (const key of unreadable) withStore((s) => s.remove(key));
      }
      read.sort((a, b) => a.at - b.at || a.seq - b.seq);
      const held = new Set(queue.map(recordId));
      const entries: Entry[] = [];
      for (const { entry } of read) {
        const e: Entry = entry.kind === "complete" ? completeEntry(entry.completion, entry.req) : entry;
        const id = recordId(e);
        if (held.has(id)) continue; // already queued again in this session: that entry deletes the record when it leaves
        held.add(id);
        entries.push(e);
      }
      finish();
      for (const e of entries) restoredWaiting.add(e);
      restoredAny = entries.length > 0;
      queue.unshift(...entries);
      notify();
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
    /** Attempts plus completions still queued. */
    pendingCount: () => queue.length,
    getState: () => ({
      pending: queue.length,
      pendingAttempts: queue.filter((e) => e.kind === "attempt").length,
      pendingReviews: queue.filter((e) => e.kind === "review").length,
      pendingReviewCompletions: queue.filter((e) => e.kind === "complete" && e.url === API_SRS.completeReview).length,
      pendingBonus: queue.filter((e) => e.kind === "complete" && e.url === API_BONUS.learn).length,
      status: status(),
      // only with a store: a sink without one reports exactly what it always did (missing = not durable)
      ...(store !== null ? { durable: durable() } : {}),
    }),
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

/**
 * The one queue the whole app shares, so FIFO holds across day pages. Created on first use, so importing this
 * module during SSR touches no `window`. In a browser with IndexedDB it is kept on the device (idb-store.ts); the root
 * layout's OfflineQueue creates it on every page so a queue left by an earlier session is sent whichever page opens first.
 */
export function getSyncSink(): HttpSink {
  shared ??= createHttpSink({ store: browserStore() });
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
