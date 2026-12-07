// In-memory HTTP implementation of SyncSink (docs/ARCHITECTURE.md section 5.1, "offline queue rules").
// IndexedDB persistence is added later behind the same interface.
//
// Scheduling: one request in flight at a time, each with a timeout. Entries are strictly first in, first out.
// A pass takes the items of one kind (attempts, or vocabulary reviews) at the head of the queue (up to the batch size,
// 50 at most, never past a completion or an item of the other kind) and sends them as one batch; a completion at the head is posted on its own. A pass keeps going while requests
// succeed and stops on the first failure.
//
// How answers are handled (attempts / completion):
// - retry with exponential backoff: network error, timeout, 408, 429 (Retry-After seconds, capped), 5xx, a 200 whose
//   body is not JSON (a captive portal page, for example);
// - a 200 whose JSON fails the response check (results that do not line up with the batch, a completion body of the
//   wrong shape): retried with the same backoff up to MAX_BAD_REPLIES times for that head, then handled like another
//   4xx (attempts/reviews dropped as rejected/invalid, a completion settles rejected 400). A completion asked again after
//   that is sent once more and settles rejected 400 at once if the answer is still unusable;
// - 401 / 403: keep everything and pause (no timer) until an `online` event or a new enqueue;
// - 413 on attempts: halve the batch; a single item that is still too large is dropped and logged;
// - other 4xx on attempts: drop the batch and log; on a completion: settle `rejected` (409 stays 409, others 400).
import {
  API,
  type AttemptInput,
  type CompleteCheckpointRequest,
  type CompleteCheckpointResponse,
  type CompleteLessonRequest,
  type CompleteLessonResponse,
  type CompletePracticeRequest,
  type CompletePracticeResponse,
} from "@/lib/attempts/contract";
import { API_SRS, type CompleteReviewRequest, type CompleteReviewResponse, type ReviewInput, type ReviewResult, type WireCardState } from "@/lib/srs/contract";
import { API_BONUS, type LearnBonusRequest, type LearnBonusResponse } from "@/lib/bonus/contract";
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
  /** Removes the `online` listener and clears timers. */
  dispose(): void;
};

// A completion entry carries its own endpoint and response check, so lesson, practice and checkpoint share the queue rules.
// `key` dedups inside the queue (the endpoint plus day and session).
type CompleteEntry = {
  kind: "complete";
  url: string;
  key: string;
  req: CompleteLessonRequest | CompletePracticeRequest | CompleteCheckpointRequest | CompleteReviewRequest | LearnBonusRequest;
  isResponse: (v: unknown) => boolean;
  settle: (r: CompleteResult<never>) => void;
  promise: Promise<CompleteResult<never>>;
};
type Entry = { kind: "attempt"; item: AttemptInput } | { kind: "review"; item: ReviewInput } | CompleteEntry;

/** How many 200 answers that fail the response check one head of the queue gets before it is given up. */
const MAX_BAD_REPLIES = 3;

type Outcome = { next: "continue" } | { next: "retry"; afterMs?: number } | { next: "pause" };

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

export function createHttpSink(options: HttpSinkOptions = {}): HttpSink {
  const doFetch: SinkFetch = options.fetch ?? ((url, init) => globalThis.fetch(url, init));
  const timers: Timers = options.timers ?? {
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
  };
  const baseDelay = options.baseDelayMs ?? 1000;
  const maxDelay = options.maxDelayMs ?? 30_000;
  const requestTimeout = options.requestTimeoutMs ?? 15_000;
  const configuredBatch = Math.max(1, Math.min(options.maxBatch ?? 50, 50));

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
  // unusable 200 answers per head of the queue (completion key, or the first item's id); kept for a completion key
  // after it is given up, so asking again does not start a new round of retries
  const badReplies = new Map<string, number>();
  /** Counts one unusable 200 for this head; true when it has reached the ceiling. */
  const tooManyBad = (key: string): boolean => {
    const n = (badReplies.get(key) ?? 0) + 1;
    badReplies.set(key, n);
    return n >= MAX_BAD_REPLIES;
  };
  let lastStatus: SinkStatus = "idle";

  const status = (): SinkStatus => (running ? "sending" : paused ? "paused" : timer !== null ? "retrying" : "idle");

  const notify = () => {
    lastStatus = status();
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
    if (status() !== lastStatus) notify();
  };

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
    queue.splice(0, n);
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
          if (!tooManyBad(head.key)) return { next: "retry" };
          console.error(`POST ${head.url} answered 200 with an unusable body ${MAX_BAD_REPLIES} times; giving up`);
          dropHead(1);
          head.settle({ status: "rejected", code: 400 });
          return { next: "continue" };
        }
        badReplies.delete(head.key);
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
        if (!tooManyBad(batch[0].id)) return { next: "retry" };
        badReplies.delete(batch[0].id);
        console.error(`POST ${url} answered 200 with unusable results ${MAX_BAD_REPLIES} times; dropping the batch`, batch.map((a) => a.id));
        dropHead(batch.length);
        if (kind === "review") deliver(rejectedAll(batch));
        else deliverAttempts(attemptsRejected(batch));
        return { next: "continue" };
      }
      badReplies.delete(batch[0].id);
      const answered = (results as { status?: unknown }[]).map((r) => DROP_STATUSES.has(String(r.status)));
      const kept = queue.splice(0, batch.length).filter((_, i) => !answered[i]);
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
    if (running || disposed) return;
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

  function enqueueComplete(
    url: string,
    key: string,
    req: CompleteLessonRequest | CompletePracticeRequest | CompleteCheckpointRequest | CompleteReviewRequest | LearnBonusRequest,
    isResponse: (v: unknown) => boolean,
  ): Promise<CompleteResult<never>> {
    const existing = queue.find((e): e is CompleteEntry => e.kind === "complete" && e.key === key);
    if (existing) return existing.promise;
    let settle!: (r: CompleteResult<never>) => void;
    const promise = new Promise<CompleteResult<never>>((resolve) => {
      settle = resolve;
    });
    resume();
    queue.push({ kind: "complete", url, key, req, isResponse, settle, promise });
    notify();
    // one flush attempt now, even if a backoff timer is waiting
    void Promise.resolve().then(() => {
      clearTimer();
      return flush();
    });
    return promise;
  }

  return {
    sendAttempt(a) {
      try {
        if (queue.some((e) => e.kind === "attempt" && e.item.id === a.id)) return;
        resume();
        queue.push({ kind: "attempt", item: a });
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
        queue.push({ kind: "review", item: r });
        notify();
        start();
      } catch (e) {
        console.error("sendReview failed", e);
      }
    },
    completeReview: (c) =>
      enqueueComplete(API_SRS.completeReview, `${API_SRS.completeReview}|${c.sessionId}`, c, isReviewResponse) as Promise<CompleteResult<CompleteReviewResponse>>,
    completeLesson: (c) =>
      enqueueComplete(API.completeLesson, `${API.completeLesson}|${c.day}|${c.sessionId}`, c, isCompleteResponse) as Promise<CompleteResult>,
    completePractice: (c) =>
      enqueueComplete(API.completePractice, `${API.completePractice}|${c.day}|${c.sessionId}`, c, isPracticeResponse) as Promise<
        CompleteResult<CompletePracticeResponse>
      >,
    completeCheckpoint: (c) =>
      enqueueComplete(API.completeCheckpoint, `${API.completeCheckpoint}|${c.afterDay}|${c.sessionId}`, c, isCheckpointResponse) as Promise<
        CompleteResult<CompleteCheckpointResponse>
      >,
    learnBonus: (r) => enqueueComplete(API_BONUS.learn, `${API_BONUS.learn}|${r.id}`, r, isBonusResponse) as Promise<CompleteResult<LearnBonusResponse>>,
    /** Attempts plus completions still queued. */
    pendingCount: () => queue.length,
    getState: () => ({
      pending: queue.length,
      pendingAttempts: queue.filter((e) => e.kind === "attempt").length,
      pendingReviews: queue.filter((e) => e.kind === "review").length,
      pendingReviewCompletions: queue.filter((e) => e.kind === "complete" && e.url === API_SRS.completeReview).length,
      pendingBonus: queue.filter((e) => e.kind === "complete" && e.url === API_BONUS.learn).length,
      status: status(),
    }),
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
 * module during SSR touches no `window`.
 */
export function getSyncSink(): HttpSink {
  shared ??= createHttpSink();
  return shared;
}
