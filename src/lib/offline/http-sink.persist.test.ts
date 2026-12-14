// The queue survives closing the app (docs/ARCHITECTURE.md 5.1 "offline queue rules"): createHttpSink with a QueueStore.
// The store here is an in-memory fake with the same contract as the IndexedDB adapter (idb-store.ts, exercised by
// e2e/offline.spec.ts): records keyed by `id`, read back in KEY order (as IndexedDB does), so the sink must sort them.
import { afterEach, describe, expect, it, vi } from "vitest";
import { API, type AttemptInput, type CompleteLessonRequest, type CompleteLessonResponse } from "@/lib/attempts/contract";
import { API_SRS, type ReviewInput } from "@/lib/srs/contract";
import { API_BONUS, type LearnBonusRequest, type LearnBonusResponse } from "@/lib/bonus/contract";
import { API_REWARDS, type CheckInRequest, type CheckInResponse, type PieceRequest, type PieceResponse } from "@/lib/rewards/contract";
import { createHttpSink } from "./http-sink";
import { recordOwner } from "@/lib/api-client/learner";
import type { QueueRecord, QueueStore } from "./queue-store";

type Reply = { status: number; body?: unknown } | Error;
type Call = { url: string; body: Record<string, unknown> & { attempts?: AttemptInput[]; reviews?: ReviewInput[] } };

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const attempt = (n: number): AttemptInput => ({
  id: uuid(n), exerciseId: "d001-read-01", sessionId: uuid(9999), source: "lesson", attemptNo: 1,
  answer: { kind: "choices", selected: [0] }, createdAt: "2026-11-25T10:00:00.000Z",
});
const review = (n: number): ReviewInput => ({
  id: uuid(n), sessionId: uuid(8888), vocabId: "v-afraid", direction: "en_th", rating: 3, reviewedAt: "2026-11-25T10:01:00.000Z",
});
const lessonReq: CompleteLessonRequest = { day: 2, sessionId: uuid(9999), completedAt: "2026-11-25T10:05:00.000Z" };
const lessonRes: CompleteLessonResponse = {
  progress: { day: 2, status: "done", score: 1, completedAt: lessonReq.completedAt }, streak: { current: 1, longest: 1 }, currentDay: 3, pendingCheckpoint: null,
};
const bonusReq: LearnBonusRequest = { id: uuid(4242), level: "A1", vocabIds: ["v-afraid"], learnedAt: "2026-11-28T10:30:00.000Z" };
const bonusRes: LearnBonusResponse = { level: "A1", created: 2, learned: 1, total: 100 };
const created = (id: string) => ({ id, status: "created", correct: true, score: 1 });

/** Answers every request: attempts / reviews created, completions with their good body. */
const allOk = (c: Call): Reply => {
  if (c.url === API.attempts) return { status: 200, body: { results: c.body.attempts!.map((a) => created(a.id)) } };
  if (c.url === API_SRS.reviews) return { status: 200, body: { results: c.body.reviews!.map((r) => ({ id: r.id, status: "created", card: {} })) } };
  if (c.url === API.completeLesson) return { status: 200, body: lessonRes };
  if (c.url === API_BONUS.learn) return { status: 200, body: bonusRes };
  if (c.url === API_REWARDS.checkIn) return { status: 200, body: { localDate: "2026-12-10", created: true, rewards: { balance: 1, lifetime: 1, level: 1 } } satisfies CheckInResponse };
  if (c.url === API_REWARDS.pieces) return { status: 200, body: { status: "created", picture: 1, piece: 4, piecesOpen: [4], rewards: { balance: 0, lifetime: 4, level: 1 } } satisfies PieceResponse };
  return { status: 500 };
};
const offline = (): Reply => new TypeError("Failed to fetch");

/**
 * The in-memory store. `fail` makes every call reject (or throw at once with `sync`); `hangLoad` never answers the
 * start-up read; `manualLoad` answers it when `answerLoad()` is called; `holdPuts` keeps every write pending until
 * `releasePuts()`.
 */
function memoryStore(opts: { fail?: boolean; sync?: boolean; hangLoad?: boolean; manualLoad?: boolean; holdPuts?: boolean; failRemoves?: number } = {}) {
  const rows = new Map<string, unknown>();
  const ops: string[] = [];
  const held: (() => void)[] = [];
  let answerLoad: () => void = () => {};
  const state = { fail: !!opts.fail };
  let failRemoves = opts.failRemoves ?? 0;
  const guard = () => {
    if (!state.fail) return;
    if (opts.sync) throw new Error("store broken");
    return Promise.reject(new Error("store broken"));
  };
  const snapshot = () => [...rows.keys()].sort().map((key) => ({ key, value: structuredClone(rows.get(key)) }));
  const store: QueueStore = {
    load: () => {
      ops.push("load");
      if (opts.hangLoad) return new Promise(() => {});
      if (opts.manualLoad) {
        const read = snapshot(); // like IndexedDB: what was there when the read began
        return new Promise((resolve) => (answerLoad = () => resolve(read)));
      }
      return guard() ?? Promise.resolve(snapshot());
    },
    put: (r: QueueRecord) => {
      ops.push(`put ${r.id}`);
      const failed = guard();
      if (failed) return failed;
      const copy = structuredClone(r); // structuredClone throws on functions
      if (opts.holdPuts) return new Promise<void>((resolve) => held.push(() => resolve(void rows.set(r.id, copy))));
      return Promise.resolve(void rows.set(r.id, copy));
    },
    remove: (key: string) => {
      ops.push(`remove ${key}`);
      if (failRemoves > 0) {
        failRemoves -= 1;
        return Promise.reject(new Error("remove failed"));
      }
      return guard() ?? Promise.resolve(void rows.delete(key));
    },
    clearLearner: (learnerId: string) => {
      ops.push(`clearLearner ${learnerId}`);
      return guard() ?? Promise.resolve(void [...rows.keys()].forEach((k) => recordOwner(rows.get(k))?.id === learnerId && rows.delete(k)));
    },
  };
  return {
    store, rows, ops, state,
    answerLoad: () => answerLoad(),
    releasePuts: () => held.splice(0).forEach((f) => f()),
  };
}

function setup(store: QueueStore | undefined, reply: (c: Call) => Reply | Promise<Reply> = allOk) {
  const calls: Call[] = [];
  let answer = reply;
  const fetch = vi.fn(async (url: string, init: { body: string }) => {
    const call: Call = { url, body: JSON.parse(init.body) };
    calls.push(call);
    const r = await answer(call);
    if (r instanceof Error) throw r;
    return { status: r.status, headers: { get: () => null }, json: async () => r.body };
  });
  const timers: { fn: () => void; ms: number; id: number; live: boolean }[] = [];
  const clock = { ms: 1_000 };
  const target = new EventTarget();
  const sink = createHttpSink({
    fetch, eventTarget: target, store, now: () => clock.ms,
    timers: {
      setTimeout: (fn, ms) => (timers.push({ fn, ms, id: timers.length + 1, live: true }), timers.length),
      clearTimeout: (id) => void (timers.find((t) => t.id === id)!.live = false),
    },
  });
  return {
    sink, calls, clock, timers,
    reply: (r: (c: Call) => Reply | Promise<Reply>) => void (answer = r),
    online: () => target.dispatchEvent(new Event("online")),
  };
}
const settle = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise<void>((r) => setTimeout(r, 0));
};
const what = (c: Call) =>
  c.url === API.attempts ? `attempts ${c.body.attempts!.map((a) => a.id.slice(-1)).join("")}`
  : c.url === API_SRS.reviews ? `reviews ${c.body.reviews!.map((r) => r.id.slice(-1)).join("")}`
  : c.url;

afterEach(() => vi.restoreAllMocks());

describe("createHttpSink with a store: writing", () => {
  it("writes every queued item when it is queued, a completion as data only (kind, key, request)", async () => {
    const m = memoryStore();
    const t = setup(m.store, offline);
    await settle();
    t.sink.sendAttempt(attempt(1));
    t.sink.sendReview(review(2));
    void t.sink.completeLesson(lessonReq);
    void t.sink.learnBonus(bonusReq);
    await settle();
    expect(m.rows.size).toBe(4);
    const complete = [...m.rows.values()].map((r) => (r as QueueRecord).entry).find((e) => e.kind === "complete" && e.completion === "lesson");
    expect(complete).toEqual({ kind: "complete", completion: "lesson", key: `${API.completeLesson}|2|${uuid(9999)}`, req: lessonReq });
    expect([...m.rows.values()].map((r) => (r as QueueRecord).entry.kind).sort()).toEqual(["attempt", "complete", "complete", "review"]);
    expect(t.sink.getState().durable).toBe(true);
  });

  it("does not write an item that is already queued a second time", async () => {
    const m = memoryStore();
    const t = setup(m.store, offline);
    await settle();
    t.sink.sendAttempt(attempt(1));
    t.sink.sendAttempt(attempt(1));
    void t.sink.completeLesson(lessonReq);
    void t.sink.completeLesson(lessonReq);
    await settle();
    expect(m.ops.filter((o) => o.startsWith("put"))).toHaveLength(2);
  });
});

describe("createHttpSink with a store: every way of leaving the queue deletes the record", () => {
  const leftRows = async (reply: (c: Call) => Reply, enqueue: (s: ReturnType<typeof setup>["sink"]) => void) => {
    const m = memoryStore();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup(m.store, reply);
    await settle();
    enqueue(t.sink);
    await settle(10);
    return { rows: m.rows, sink: t.sink };
  };

  it("stored, duplicate and rejected attempts are deleted; one with no usable status stays", async () => {
    const { rows } = await leftRows(
      (c) => (c.url === API.attempts && c.body.attempts!.length === 4
        ? { status: 200, body: { results: [created(uuid(1)), { id: uuid(2), status: "duplicate" }, { id: uuid(3), status: "rejected", reason: "invalid" }, { id: uuid(4), status: "weird" }] } }
        : { status: 500 }),
      (s) => [1, 2, 3, 4].forEach((n) => s.sendAttempt(attempt(n))),
    );
    expect([...rows.keys()]).toEqual([`attempt|${uuid(4)}`]);
  });

  it("a batch dropped on a 4xx, and a single item dropped on 413, are deleted", async () => {
    expect((await leftRows(() => ({ status: 400 }), (s) => [1, 2].forEach((n) => s.sendAttempt(attempt(n))))).rows.size).toBe(0);
    expect((await leftRows(() => ({ status: 413 }), (s) => s.sendReview(review(1)))).rows.size).toBe(0);
  });

  it("settled reviews are deleted", async () => {
    expect((await leftRows(allOk, (s) => [1, 2].forEach((n) => s.sendReview(review(n))))).rows.size).toBe(0);
  });

  it("a completion is deleted when it is done and when it is rejected", async () => {
    expect((await leftRows(allOk, (s) => void s.completeLesson(lessonReq))).rows.size).toBe(0);
    expect((await leftRows(() => ({ status: 409 }), (s) => void s.completeLesson(lessonReq))).rows.size).toBe(0);
  });

  it("a completion given up after unusable 200s is deleted", async () => {
    const m = memoryStore();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup(m.store, () => ({ status: 200, body: { nope: true } }));
    await settle();
    void t.sink.completeLesson(lessonReq);
    await settle();
    for (let i = 0; i < 2; i++) {
      t.clock.ms += 60_000;
      const timer = t.timers.find((x) => x.live)!;
      timer.live = false;
      timer.fn();
      await settle();
    }
    expect(t.calls).toHaveLength(3);
    expect(t.sink.getState().pending).toBe(0);
    expect(m.rows.size).toBe(0);
  });

  it("an item still waiting (offline) stays written", async () => {
    expect((await leftRows(offline, (s) => s.sendAttempt(attempt(1)))).rows.size).toBe(1);
  });
});

describe("createHttpSink with a store: restoring at start-up", () => {
  it("sends what an earlier session left, in the order it was queued (not the store's key order)", async () => {
    const m = memoryStore();
    const first = setup(m.store, offline);
    await settle();
    first.sink.sendAttempt(attempt(9));
    first.clock.ms += 1;
    first.sink.sendReview(review(1));
    first.clock.ms += 1;
    void first.sink.completeLesson(lessonReq);
    first.sink.sendAttempt(attempt(3)); // same ms as the completion: the per-sink counter keeps the order
    await settle();
    first.sink.dispose(); // the app is closed

    const next = setup(m.store);
    expect(next.calls).toHaveLength(0);
    await settle(10);
    expect(next.calls.map(what)).toEqual(["attempts 9", "reviews 1", API.completeLesson, "attempts 3"]);
    expect(m.rows.size).toBe(0);
    expect(next.sink.getState().pending).toBe(0);
  });

  it("a restored completion is sent with its request and settles into nothing; the end-of-restore callback fires once", async () => {
    const m = memoryStore();
    const first = setup(m.store, offline);
    await settle();
    void first.sink.learnBonus(bonusReq);
    await settle();
    first.sink.dispose();

    const next = setup(m.store, () => ({ status: 503 }));
    const sent = vi.fn();
    next.sink.onRestoredSent(sent);
    await settle(10);
    expect(next.sink.getState()).toMatchObject({ pending: 1, pendingBonus: 1 });
    expect(sent).not.toHaveBeenCalled();
    next.reply(allOk);
    next.online();
    await settle(10);
    expect(next.calls.at(-1)).toEqual({ url: API_BONUS.learn, body: bonusReq });
    expect(next.sink.getState().pending).toBe(0);
    expect(m.rows.size).toBe(0);
    expect(sent).toHaveBeenCalledTimes(1);
    // new items later never fire it again
    next.sink.sendAttempt(attempt(5));
    await settle(10);
    expect(sent).toHaveBeenCalledTimes(1);
    // a late listener hears that it already happened, once
    const late = vi.fn();
    next.sink.onRestoredSent(late);
    await settle();
    expect(late).toHaveBeenCalledTimes(1);
  });

  it("a check-in and a piece are stored keyed by url|id and sent again by the next session", async () => {
    const checkInReq: CheckInRequest = { id: uuid(6161), checkedInAt: "2026-12-10T01:00:00.000Z" };
    const pieceReq: PieceRequest = { id: uuid(6262), picture: 1, piece: 4 };
    const m = memoryStore();
    const first = setup(m.store, offline);
    await settle();
    void first.sink.checkIn(checkInReq);
    void first.sink.buyPiece(pieceReq);
    await settle();
    expect([...m.rows.values()].map((r) => (r as QueueRecord).entry)).toEqual([
      { kind: "complete", completion: "checkin", key: `${API_REWARDS.checkIn}|${checkInReq.id}`, req: checkInReq },
      { kind: "complete", completion: "piece", key: `${API_REWARDS.pieces}|${pieceReq.id}`, req: pieceReq },
    ]);
    first.sink.dispose();

    const next = setup(m.store, allOk);
    await settle(10);
    expect(next.calls).toEqual([{ url: API_REWARDS.checkIn, body: checkInReq }, { url: API_REWARDS.pieces, body: pieceReq }]);
    expect(m.rows.size).toBe(0);
  });

  it("a piece stored in the old shape {id, week, piece} is never sent: skipped as unreadable and kept (no screen ever queued one)", async () => {
    const m = memoryStore();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = uuid(6363);
    const key = `complete|${API_REWARDS.pieces}|${id}`;
    m.rows.set(key, { id: key, at: 1, seq: 1, entry: { kind: "complete", completion: "piece", key: `${API_REWARDS.pieces}|${id}`, req: { id, week: 1, piece: 4 } } });
    const t = setup(m.store, allOk);
    await settle(10);
    expect(t.calls).toEqual([]);
    expect([...m.rows.keys()]).toEqual([key]);
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/cannot read/), [key]);
  });

  it("never fires the end-of-restore callback when nothing was restored", async () => {
    const t = setup(memoryStore().store);
    const sent = vi.fn();
    t.sink.onRestoredSent(sent);
    t.sink.sendAttempt(attempt(1));
    await settle(10);
    expect(t.calls).toHaveLength(1);
    expect(sent).not.toHaveBeenCalled();
  });

  it("items queued before the restore finished go after the restored ones", async () => {
    const m = memoryStore();
    const first = setup(m.store, offline);
    await settle();
    first.sink.sendAttempt(attempt(1));
    await settle();
    first.sink.dispose();

    const next = setup(m.store);
    next.sink.sendAttempt(attempt(2)); // synchronously, before the store answered
    await settle(10);
    expect(next.calls.map(what)).toEqual(["attempts 12"]);
  });

  it("skips a record that cannot be read back WITHOUT deleting it (another build may read it), and sends the rest", async () => {
    const m = memoryStore();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    m.rows.set("junk", 42);
    m.rows.set("attempt|bad", { id: "attempt|bad", at: 1, seq: 0, entry: { kind: "attempt", item: { id: "not-a-uuid" } } });
    m.rows.set("complete|bad", { id: "complete|bad", at: 1, seq: 1, entry: { kind: "complete", completion: "teleport", key: "x", req: {} } });
    m.rows.set(`attempt|${uuid(1)}`, { id: `attempt|${uuid(1)}`, at: 2, seq: 0, entry: { kind: "attempt", item: attempt(1) } });
    m.rows.set("future|1", { id: "future|1", at: 0, seq: 0, entry: { kind: "voice_note", blob: "…" }, version: 9 });
    const t = setup(m.store);
    await settle(10);
    expect(t.calls.map(what)).toEqual(["attempts 1"]);
    expect([...m.rows.keys()].sort()).toEqual(["attempt|bad", "complete|bad", "future|1", "junk"]);
    expect(m.ops.filter((o) => o.startsWith("remove"))).toEqual([`remove attempt|${uuid(1)}`]);
    expect(t.sink.getState()).toMatchObject({ pending: 0, durable: true }); // not queued, not counted
    expect(err).toHaveBeenCalled();
  });
});

describe("createHttpSink with a store that does not work", () => {
  for (const [name, opts] of [["rejects", { fail: true }], ["throws", { fail: true, sync: true }]] as const) {
    it(`a store that ${name}: logs once, keeps sending from memory, reports it is not durable`, async () => {
      const err = vi.spyOn(console, "error").mockImplementation(() => {});
      const m = memoryStore(opts);
      const t = setup(m.store);
      t.sink.sendAttempt(attempt(1));
      void t.sink.completeLesson(lessonReq);
      t.sink.sendAttempt(attempt(2));
      await settle(10);
      expect(t.calls.map(what)).toEqual(["attempts 1", API.completeLesson, "attempts 2"]);
      expect(t.sink.getState()).toMatchObject({ pending: 0, durable: false });
      expect(err).toHaveBeenCalledTimes(1);
    });
  }

  it("a store whose load never answers: after a while the sink gives up on it and sends from memory", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup(memoryStore({ hangLoad: true }).store);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.calls).toHaveLength(0);
    const timer = t.timers.find((x) => x.live)!;
    timer.live = false;
    timer.fn();
    await settle(10);
    expect(t.calls.map(what)).toEqual(["attempts 1"]);
    // its writes work, so what is queued is kept after all (a store that failed can recover: review item 6)
    expect(t.sink.getState().durable).toBe(true);
    expect(err).toHaveBeenCalledTimes(1);
  });

  it("without a store the sink is not durable and sends at once (the old in-memory queue)", async () => {
    const t = setup(undefined);
    t.sink.sendAttempt(attempt(1));
    expect(t.sink.getState().durable ?? false).toBe(false);
    await settle();
    expect(t.calls).toHaveLength(1);
  });
});

// Two tabs (or a reload racing the old page) share one IndexedDB. Decision: a sink restores ONCE, at start-up, and only
// ever deletes the records of items it held itself. Both tabs may send the same restored item (the server deduplicates);
// a record deleted by the other tab is deleted again without error; an item a tab queued later is never deleted by the other.
describe("createHttpSink: two sinks over one store", () => {
  it("both send the restored items, deleting twice is harmless, and neither deletes what the other queued later", async () => {
    const m = memoryStore();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const old = setup(m.store, offline);
    await settle();
    old.sink.sendAttempt(attempt(1));
    void old.sink.completeLesson(lessonReq);
    await settle();
    old.sink.dispose();

    const a = setup(m.store, offline);
    const b = setup(m.store, offline);
    await settle(10);
    expect(a.sink.getState().pending).toBe(2);
    expect(b.sink.getState().pending).toBe(2);

    b.sink.sendAttempt(attempt(7)); // B's own new answer, written while A still holds the old items
    await settle();
    a.reply(allOk);
    a.online();
    await settle(10);
    expect(a.calls.map(what).slice(-2)).toEqual(["attempts 1", API.completeLesson]);
    expect([...m.rows.keys()]).toEqual([`attempt|${uuid(7)}`]);

    b.reply(allOk);
    b.online();
    await settle(10);
    expect(b.calls.map(what).slice(-3)).toEqual(["attempts 1", API.completeLesson, "attempts 7"]);
    expect(m.rows.size).toBe(0);
    expect(b.sink.getState().pending).toBe(0);
    expect(err).not.toHaveBeenCalled();

    // and had B closed before sending, its own answer would still be there for the next start
    const m2 = memoryStore();
    const x = setup(m2.store, offline);
    const y = setup(m2.store, offline);
    await settle();
    y.sink.sendAttempt(attempt(8));
    x.reply(allOk);
    x.online();
    await settle(10);
    expect([...m2.rows.keys()]).toEqual([`attempt|${uuid(8)}`]);
  });
});

// Item 1 of the review: an item counts as kept only once its write has finished.
describe("createHttpSink with a store: durable only after the write", () => {
  it("is not durable while a write is pending, durable once it has finished", async () => {
    const m = memoryStore({ holdPuts: true });
    const t = setup(m.store, offline);
    await settle();
    expect(t.sink.getState().durable).toBe(true); // nothing waiting to be written
    t.sink.sendAttempt(attempt(1));
    expect(t.sink.getState().durable).toBe(false);
    const seen: boolean[] = [];
    t.sink.subscribe(() => seen.push(t.sink.getState().durable === true));
    m.releasePuts();
    await settle();
    expect(t.sink.getState().durable).toBe(true);
    expect(seen.at(-1)).toBe(true); // subscribers hear the change
  });

  it("a store that failed and works again becomes durable again, after rewriting what it missed", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memoryStore();
    const t = setup(m.store, offline);
    await settle();
    m.state.fail = true;
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.sink.getState().durable).toBe(false);
    expect(m.rows.size).toBe(0);
    m.state.fail = false;
    t.sink.sendAttempt(attempt(2)); // the next write succeeds: the store works again
    await settle();
    expect([...m.rows.keys()].sort()).toEqual([`attempt|${uuid(1)}`, `attempt|${uuid(2)}`]);
    expect(t.sink.getState().durable).toBe(true);
    expect(err).toHaveBeenCalledTimes(1);
  });
});

// Item 2: a start-up read that answers after the time limit is still applied, ahead of this session's items.
describe("createHttpSink with a store: a late start-up read", () => {
  const leftBehind = async () => {
    const m = memoryStore({ manualLoad: true });
    m.rows.set(`attempt|${uuid(1)}`, { id: `attempt|${uuid(1)}`, at: 1, seq: 0, entry: { kind: "attempt", item: attempt(1) } });
    m.rows.set(`attempt|${uuid(2)}`, { id: `attempt|${uuid(2)}`, at: 2, seq: 0, entry: { kind: "attempt", item: attempt(2) } });
    return m;
  };
  const timeout = async (t: ReturnType<typeof setup>) => {
    const timer = t.timers.find((x) => x.live && x.ms === 5_000)!;
    timer.live = false;
    timer.fn();
    await settle();
  };

  it("puts the late rows ahead of what this session queued, without sending an item twice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = await leftBehind();
    const t = setup(m.store, offline);
    t.sink.sendAttempt(attempt(2)); // the same answer again (its record id is already in the store)
    void t.sink.completeLesson(lessonReq);
    await timeout(t); // gives up waiting: sends from memory (offline here)
    m.answerLoad();
    await settle(10);
    expect(t.sink.getState().pending).toBe(3);
    t.reply(allOk);
    t.online();
    await settle(10);
    expect(t.calls.map(what).slice(-2)).toEqual(["attempts 12", API.completeLesson]);
    expect(t.sink.getState().pending).toBe(0);
  });

  it("does not disturb a request in flight: the late rows go after it, ahead of everything still queued", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = await leftBehind();
    const t = setup(m.store);
    let answer!: (r: Reply) => void;
    t.reply((c) => (c.url === API.attempts && c.body.attempts![0].id === uuid(5) ? new Promise<Reply>((r) => (answer = r)) : allOk(c)));
    await timeout(t);
    t.sink.sendAttempt(attempt(5));
    void t.sink.completeLesson(lessonReq);
    await settle();
    expect(t.calls.map(what)).toEqual(["attempts 5"]); // in flight
    m.answerLoad();
    await settle();
    answer({ status: 200, body: { results: [created(uuid(5))] } });
    await settle(10);
    expect(t.calls.map(what)).toEqual(["attempts 5", "attempts 12", API.completeLesson]);
    expect(t.sink.getState().pending).toBe(0);
  });
});

// Item 3: the learner's way out of a queue that never empties (the card in /settings).
describe("createHttpSink: discardAll and the oldest waiting item", () => {
  it("reports when the oldest waiting item was queued, null when nothing waits", async () => {
    const m = memoryStore();
    const t = setup(m.store, offline);
    await settle();
    expect(t.sink.getState().oldestAt).toBeNull();
    t.clock.ms = 5_000;
    t.sink.sendAttempt(attempt(1));
    t.clock.ms = 9_000;
    t.sink.sendReview(review(2));
    expect(t.sink.getState().oldestAt).toBe(5_000);
    // restored items keep the time they were first queued
    await settle();
    t.sink.dispose();
    const next = setup(m.store, offline);
    await settle(10);
    expect(next.sink.getState().oldestAt).toBe(5_000);
  });

  it("empties the queue and the store (unreadable records too), settles waiting completions rejected, and tells result listeners", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memoryStore();
    m.rows.set("junk", 42);
    const t = setup(m.store, offline);
    await settle();
    const attempts: unknown[] = [];
    const reviews: unknown[] = [];
    t.sink.onAttemptResult((r) => attempts.push(r));
    t.sink.onReviewResult((r) => reviews.push(r));
    t.sink.sendAttempt(attempt(1));
    t.sink.sendReview(review(2));
    const done = t.sink.completeLesson(lessonReq);
    await settle();
    t.sink.discardAll();
    expect(t.sink.getState()).toMatchObject({ pending: 0, oldestAt: null });
    await settle();
    expect(m.rows.size).toBe(0);
    expect(await done).toEqual({ status: "queued" }); // it had already answered "queued" (offline) before the discard
    expect(attempts).toEqual([{ id: uuid(1), status: "rejected", reason: "invalid" }]);
    expect(reviews).toEqual([{ id: uuid(2), status: "rejected", reason: "invalid" }]);
  });

  it("a completion still waiting for its first answer settles rejected", async () => {
    const t = setup(memoryStore().store, () => new Promise<Reply>(() => {}));
    await settle();
    const p = t.sink.completeLesson(lessonReq);
    t.sink.discardAll();
    expect(await p).toEqual({ status: "rejected", code: 400 });
  });

  it("an answer to a request sent before the discard does not remove what was queued after it", async () => {
    let answer!: (r: Reply) => void;
    const t = setup(memoryStore().store);
    t.reply(() => new Promise<Reply>((r) => (answer = r)));
    await settle();
    t.sink.sendAttempt(attempt(1));
    await settle();
    t.sink.discardAll();
    t.reply(allOk);
    t.sink.sendAttempt(attempt(2));
    answer({ status: 200, body: { results: [created(uuid(1))] } });
    await settle(10);
    expect(t.calls.map(what)).toEqual(["attempts 1", "attempts 2"]);
    expect(t.sink.getState().pending).toBe(0);
  });
});

// Second review round.
describe("createHttpSink: discardAll against work started before it", () => {
  it("a start-up read that answers after the discard is ignored: nothing queued, nothing sent, store empty", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memoryStore({ manualLoad: true });
    m.rows.set(`attempt|${uuid(1)}`, { id: `attempt|${uuid(1)}`, at: 1, seq: 0, entry: { kind: "attempt", item: attempt(1) } });
    const t = setup(m.store);
    t.sink.discardAll();
    await settle();
    m.answerLoad();
    await settle(10);
    expect(t.sink.getState().pending).toBe(0);
    expect(t.calls).toHaveLength(0);
    expect(m.rows.size).toBe(0);
  });

  it("a request that fails after the discard leaves no backoff behind: the next answer is sent at once", async () => {
    const t = setup(memoryStore().store);
    let fail!: (e: Error) => void;
    t.reply(() => new Promise<Reply>((_, reject) => (fail = reject)));
    await settle();
    t.sink.sendAttempt(attempt(1));
    await settle();
    t.sink.discardAll();
    t.reply(allOk);
    fail(new TypeError("Failed to fetch"));
    await settle();
    expect(t.timers.filter((x) => x.live && x.ms !== 15_000)).toHaveLength(0); // no retry timer
    t.sink.sendAttempt(attempt(2));
    await settle(10);
    expect(t.calls.map(what)).toEqual(["attempts 1", "attempts 2"]);
    expect(t.sink.getState()).toMatchObject({ pending: 0, status: "idle" });
  });
});

describe("createHttpSink: a deletion that failed", () => {
  it("is done again once the store works again, so the next start does not send the item twice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memoryStore({ failRemoves: 1 });
    const t = setup(m.store);
    await settle();
    t.sink.sendAttempt(attempt(1));
    await settle(10);
    expect(t.sink.getState().pending).toBe(0);
    expect([...m.rows.keys()]).toEqual([`attempt|${uuid(1)}`]); // the delete failed
    t.reply(offline);
    t.sink.sendAttempt(attempt(2)); // the next write works: the store has recovered
    await settle(10);
    expect([...m.rows.keys()]).toEqual([`attempt|${uuid(2)}`]);
    t.sink.dispose();

    const next = setup(m.store);
    await settle(10);
    expect(next.calls.map(what)).toEqual(["attempts 2"]);
  });

  it("a late start-up read never brings back an item whose deletion is still pending", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memoryStore({ manualLoad: true, failRemoves: 1 });
    m.rows.set(`attempt|${uuid(1)}`, { id: `attempt|${uuid(1)}`, at: 1, seq: 0, entry: { kind: "attempt", item: attempt(1) } });
    const t = setup(m.store);
    const timer = t.timers.find((x) => x.live && x.ms === 5_000)!;
    timer.live = false;
    timer.fn(); // gives up waiting for the read
    await settle();
    t.sink.sendAttempt(attempt(1)); // the same answer queued again in this session, sent, its delete fails
    await settle(10);
    m.answerLoad(); // the old read, which still has it
    await settle(10);
    expect(t.calls.map(what)).toEqual(["attempts 1"]);
    expect(t.sink.getState().pending).toBe(0);
  });
});
