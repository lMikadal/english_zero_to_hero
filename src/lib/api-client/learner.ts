// Whose page this is, as the browser knows it (docs/plans/login-plan.md F.2). Client-safe, no imports.
//
// NOT authentication. On the server the learner of a request comes ONLY from getCurrentUserId() (src/lib/server/current-user.ts).
// This value labels the items of the offline queue (each record keeps the learner who recorded it) and is sent as the
// `learner-claim` header, so the server can REFUSE an item recorded for a different learner (runJsonRoute, 401). Anyone can
// send any claim: the worst a false one can do is get the request refused.

/** The learner an offline queue item belongs to. `name` is only for telling another learner that items wait for them. */
export type QueueLearner = { id: string; name: string };

/**
 * The single learner before login exists (the same id as LOCAL_USER_ID in src/lib/server/current-user.ts, which this module
 * cannot import: that one reaches the database). Records written before learners were recorded belong to this learner.
 */
export const LOCAL_LEARNER: QueueLearner = Object.freeze({ id: "local", name: "เจ้าของแอป" });

/** Lower case; NOT x-ezh-*: src/lib/access/peer-stamp.ts deletes every x-ezh-* header a client sends. */
export const LEARNER_CLAIM_HEADER = "learner-claim";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function isQueueLearner(v: unknown): v is QueueLearner {
  return isObject(v) && typeof v.id === "string" && v.id.length > 0 && typeof v.name === "string";
}

/**
 * Whose a stored queue record is, decided by `learner.id` alone (any non-empty string; a missing or non-string name is "").
 * A record with no `learner` at all (written before PR 3 of the login plan, when there was one learner) is the local
 * learner's. A record whose learner id cannot be read is nobody's (null: never sent, never deleted; counted as unreadable
 * so it is never invisible). The one rule, used by the sink and by the IndexedDB store's clearLearner.
 */
export function recordOwner(value: unknown): QueueLearner | null {
  if (!isObject(value) || !("learner" in value)) return LOCAL_LEARNER;
  const l = value.learner;
  if (!isObject(l) || typeof l.id !== "string" || l.id.length === 0) return null;
  return { id: l.id, name: typeof l.name === "string" ? l.name : "" };
}

// undefined: not bound yet = the local learner (the only one until login; the root layout always binds it).
let bound: QueueLearner | null | undefined;
const listeners = new Set<(l: QueueLearner | null) => void>();

const current = (): QueueLearner | null => (bound === undefined ? LOCAL_LEARNER : bound);
const sameLearner = (a: QueueLearner | null, b: QueueLearner | null) => (a === null || b === null ? a === b : a.id === b.id);

function set(next: QueueLearner | null | undefined) {
  const was = current();
  bound = next;
  const now = current();
  if (sameLearner(was, now)) return;
  for (const cb of [...listeners]) {
    try {
      cb(now);
    } catch (e) {
      console.error("page learner listener threw", e);
    }
  }
}

/**
 * The root layout's learner for this page (null = nobody signed in), bound by OfflineQueue while it renders, before the page
 * inside it renders. Does nothing on the server, where one module value would be shared by every request.
 */
export function bindPageLearner(learner: QueueLearner | null): void {
  if (typeof window === "undefined") return;
  set(learner === null ? null : { id: learner.id, name: learner.name });
}

/** The page's learner: what the root layout bound, else the local learner. */
export function pageLearner(): QueueLearner | null {
  return current();
}

/** Called when a DIFFERENT learner is bound (getSyncSink retires the old learner's sink). Returns the unsubscribe function. */
export function onPageLearnerChange(cb: (l: QueueLearner | null) => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

/** Tests only: back to "not bound". */
export function resetPageLearnerForTests(): void {
  set(undefined);
}
