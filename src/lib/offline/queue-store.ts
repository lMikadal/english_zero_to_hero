// Where the offline queue is kept between sessions (docs/ARCHITECTURE.md 5.1, "offline queue rules"). Types only.
// The browser's implementation is idb-store.ts (IndexedDB); tests use an in-memory fake with the same contract.
// Changing what a record holds needs no IndexedDB version change (see idb-store.ts: never raise VERSION).
import type { AttemptInput, CompleteCheckpointRequest, CompleteLessonRequest, CompletePracticeRequest } from "@/lib/attempts/contract";
import type { CompleteReviewRequest, ReviewInput } from "@/lib/srs/contract";
import type { LearnBonusRequest } from "@/lib/bonus/contract";
import type { CheckInRequest, PieceRequest } from "@/lib/rewards/contract";
import type { QueueLearner } from "@/lib/api-client/learner";

/** Which completion endpoint a queued completion goes to; the sink rebuilds its URL and response check from this. */
export type CompletionKind = "lesson" | "practice" | "checkpoint" | "review" | "bonus" | "checkin" | "piece";

/** A queue entry as data only: a completion's promise and callbacks are rebuilt when it is restored. */
export type StoredEntry =
  | { kind: "attempt"; item: AttemptInput }
  | { kind: "review"; item: ReviewInput }
  | {
      kind: "complete";
      completion: CompletionKind;
      key: string;
      req: CompleteLessonRequest | CompletePracticeRequest | CompleteCheckpointRequest | CompleteReviewRequest | LearnBonusRequest | CheckInRequest | PieceRequest;
    };

/**
 * One queued item. `id` is the record key, the same for the same item in every tab (`attempt|<id>`, `review|<id>`,
 * `complete|<queue key>`), so writing it twice overwrites and deleting it twice is harmless. Queue order is `at` (ms when
 * it was queued), then `seq` (a per-session counter for items queued in the same ms). `learner`: who recorded it
 * (docs/plans/login-plan.md F.2); only that learner's sink sends or deletes it. A record an earlier build wrote has no
 * `learner` and is the local learner's (recordOwner in src/lib/api-client/learner.ts).
 */
export type QueueRecord = { id: string; at: number; seq: number; learner: QueueLearner; entry: StoredEntry };

export interface QueueStore {
  /** Every record, in any order, as raw values: the sink checks each one and deletes what it cannot read. */
  load(): Promise<{ key: string; value: unknown }[]>;
  put(record: QueueRecord): Promise<void>;
  /** Deleting a record that is not there is not an error. */
  remove(key: string): Promise<void>;
  /**
   * Deletes every record of this learner (recordOwner), readable or not, in one transaction: the learner's explicit discard
   * on /settings only. Never another learner's: there is no way to clear the whole store.
   */
  clearLearner(learnerId: string): Promise<void>;
}
