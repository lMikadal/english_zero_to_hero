// The offline queue is bound to the learner who recorded each item (docs/plans/login-plan.md F.2, PR 3). A sink sends only
// its own learner's records, claims that learner on every request (learner-claim), pauses on 401 and never drops; another
// learner's records stay on the device untouched and are only counted. Records written before learners were recorded
// (no `learner`) are the local learner's. The store is an in-memory fake with the contract of idb-store.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { API, type AttemptInput, type CompleteLessonRequest, type CompleteLessonResponse } from "@/lib/attempts/contract";
import { LEARNER_CLAIM_HEADER, LOCAL_LEARNER, recordOwner, type QueueLearner } from "@/lib/api-client/learner";
import { createHttpSink } from "./http-sink";
import type { QueueRecord, QueueStore } from "./queue-store";

type Reply = { status: number; body?: unknown } | Error;
type Call = { url: string; headers: Record<string, string>; body: { attempts?: AttemptInput[] } & Record<string, unknown> };

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const attempt = (n: number): AttemptInput => ({
  id: uuid(n), exerciseId: "d001-read-01", sessionId: uuid(9999), source: "lesson", attemptNo: 1,
  answer: { kind: "choices", selected: [0] }, createdAt: "2026-11-25T10:00:00.000Z",
});
const lessonReq: CompleteLessonRequest = { day: 2, sessionId: uuid(9999), completedAt: "2026-11-25T10:05:00.000Z" };
const lessonRes: CompleteLessonResponse = {
  progress: { day: 2, status: "done", score: 1, completedAt: lessonReq.completedAt }, streak: { current: 1, longest: 1 }, currentDay: 3, pendingCheckpoint: null,
};
const A: QueueLearner = { id: "a1", name: "เอ" };
const B: QueueLearner = { id: "b2", name: "บี" };

/** A record as an earlier build wrote it: no `learner` at all. */
const legacy = (n: number, at = n) => ({ id: `attempt|${uuid(n)}`, at, seq: 0, entry: { kind: "attempt", item: attempt(n) } });
/** A record of the given learner. */
const of = (l: QueueLearner, n: number, at = n): QueueRecord => ({ ...legacy(n, at), learner: l }) as QueueRecord;

const allOk = (c: Call): Reply => {
  if (c.url === API.attempts) return { status: 200, body: { results: c.body.attempts!.map((a) => ({ id: a.id, status: "created", correct: true, score: 1 })) } };
  if (c.url === API.completeLesson) return { status: 200, body: lessonRes };
  return { status: 500 };
};
const offline = (): Reply => new TypeError("Failed to fetch");

function memoryStore(initial: Record<string, unknown>[] = []) {
  const rows = new Map<string, unknown>(initial.map((r) => [r.id as string, structuredClone(r)]));
  const ops: string[] = [];
  const store: QueueStore = {
    load: async () => [...rows.keys()].sort().map((key) => ({ key, value: structuredClone(rows.get(key)) })),
    put: async (r) => void (ops.push(`put ${r.id}`), rows.set(r.id, structuredClone(r))),
    remove: async (k) => void (ops.push(`remove ${k}`), rows.delete(k)),
    clearLearner: async (id) => {
      ops.push(`clearLearner ${id}`);
      for (const k of [...rows.keys()]) if (recordOwner(rows.get(k))?.id === id) rows.delete(k);
    },
  };
  return { store, rows, ops };
}

function setup(store: QueueStore | undefined, learner: QueueLearner | null | undefined, reply: (c: Call) => Reply = allOk) {
  const calls: Call[] = [];
  let answer = reply;
  const fetch = vi.fn(async (url: string, init: { headers: Record<string, string>; body: string }) => {
    const call: Call = { url, headers: init.headers, body: JSON.parse(init.body) };
    calls.push(call);
    const r = answer(call);
    if (r instanceof Error) throw r;
    return { status: r.status, headers: { get: () => null }, json: async () => r.body };
  });
  const target = new EventTarget();
  const sink = createHttpSink({
    fetch, eventTarget: target, store, ...(learner === undefined ? {} : { learner }),
    timers: { setTimeout: () => 0, clearTimeout: () => {} }, // no retry timer ever fires: tests drive `online`
  });
  return { sink, calls, reply: (r: (c: Call) => Reply) => void (answer = r), online: () => target.dispatchEvent(new Event("online")) };
}
const settle = async (n = 8) => {
  for (let i = 0; i < n; i++) await new Promise<void>((r) => setTimeout(r, 0));
};
/** Each request as the last digits of the attempt ids it carried, e.g. "12" (a completion: its URL). */
const sentIds = (calls: Call[]) => calls.map((c) => c.body.attempts?.map((a) => a.id.slice(-1)).join("") ?? c.url);

afterEach(() => vi.restoreAllMocks());

describe("records carry their learner", () => {
  it("every record written says who recorded it ({ id, name } of the sink's learner)", async () => {
    const m = memoryStore();
    const t = setup(m.store, A, offline);
    await settle();
    t.sink.sendAttempt(attempt(1));
    void t.sink.completeLesson(lessonReq);
    await settle();
    expect([...m.rows.values()].map((r) => (r as QueueRecord).learner)).toEqual([A, A]);
  });

  it("a sink created without a learner is the local learner's (the only learner before login)", async () => {
    const m = memoryStore();
    const t = setup(m.store, undefined, offline);
    await settle();
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect((m.rows.get(`attempt|${uuid(1)}`) as QueueRecord).learner).toEqual(LOCAL_LEARNER);
  });
});

describe("every request claims the sink's learner", () => {
  it("attempts and completions are sent with learner-claim: <id>, and nothing about the learner in the URL or body", async () => {
    const t = setup(undefined, A);
    t.sink.sendAttempt(attempt(1));
    await settle();
    await t.sink.completeLesson(lessonReq);
    expect(t.calls).toHaveLength(2);
    for (const c of t.calls) {
      expect(c.headers).toEqual({ "content-type": "application/json", [LEARNER_CLAIM_HEADER]: "a1" });
      expect(c.url).not.toContain("a1");
      expect(JSON.stringify(c.body)).not.toContain("a1");
    }
  });
});

describe("old records (written before learners were recorded) are the local learner's", () => {
  it("the local sink restores, sends (claiming local) and deletes them, exactly as before", async () => {
    const m = memoryStore([legacy(1), legacy(2)]);
    const t = setup(m.store, LOCAL_LEARNER);
    await settle();
    expect(sentIds(t.calls)).toEqual(["12"]);
    expect(t.calls[0].headers[LEARNER_CLAIM_HEADER]).toBe("local");
    expect(m.rows.size).toBe(0);
    expect(t.sink.getState().others).toEqual([]);
  });

  it("another learner's sink never sends or deletes them: they wait for the local learner and are counted", async () => {
    const m = memoryStore([legacy(1), legacy(2)]);
    const before = structuredClone([...m.rows.entries()]);
    const t = setup(m.store, B);
    await settle();
    expect(t.calls).toEqual([]);
    expect([...m.rows.entries()]).toEqual(before);
    expect(t.sink.getState()).toMatchObject({ pending: 0, others: [{ id: "local", name: LOCAL_LEARNER.name, count: 2 }] });
  });
});

describe("another learner's records", () => {
  it("are not sent, not deleted, not changed and not in `pending`; they are counted per learner", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memoryStore([of(A, 1), of(B, 2), of(A, 3), of(B, 4), { ...of(B, 5), entry: { kind: "voice_note" } }]);
    const before = structuredClone(m.rows);
    const t = setup(m.store, A);
    await settle();
    t.sink.sendAttempt(attempt(6));
    await settle();
    expect(sentIds(t.calls).join("")).toBe("136"); // only A's, in order
    expect(t.calls.every((c) => c.headers[LEARNER_CLAIM_HEADER] === "a1")).toBe(true);
    expect([...m.rows.keys()].sort()).toEqual([...before.keys()].filter((k) => recordOwner(before.get(k))?.id === "b2").sort());
    for (const k of m.rows.keys()) expect(m.rows.get(k)).toEqual(before.get(k)); // untouched, not re-labelled
    // B's records, readable or not, are all waiting for B
    expect(t.sink.getState()).toMatchObject({ pending: 0, others: [{ id: "b2", name: "บี", count: 3 }] });
  });

  it("`others` is the same array between reads (safe for useSyncExternalStore) and lists each learner once", async () => {
    const m = memoryStore([of(B, 1), legacy(2), of(B, 3)]);
    const t = setup(m.store, A);
    await settle();
    const first = t.sink.getState().others;
    expect(t.sink.getState().others).toBe(first);
    expect(first).toEqual([{ id: "b2", name: "บี", count: 2 }, { id: "local", name: LOCAL_LEARNER.name, count: 1 }]);
  });

  it("a record whose learner cannot be read is nobody's: never sent, never deleted, but counted as unreadable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memoryStore([{ ...legacy(1), learner: { id: 7 } }]);
    const t = setup(m.store, LOCAL_LEARNER);
    await settle();
    expect(t.sink.getState()).toMatchObject({ others: [], unreadable: 1 });
    t.sink.discardAll();
    await settle();
    expect(t.calls).toEqual([]);
    expect(m.rows.size).toBe(1);
    expect(t.sink.getState()).toMatchObject({ others: [], unreadable: 1 });
  });

  it("this learner's records that this build cannot read are counted as unreadable too (kept, never sent)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memoryStore([{ ...legacy(1), entry: { kind: "voice_note" } }, legacy(2)]);
    const t = setup(m.store, LOCAL_LEARNER);
    await settle();
    expect(sentIds(t.calls)).toEqual(["2"]);
    expect(t.sink.getState()).toMatchObject({ pending: 0, unreadable: 1 });
  });

  it("a learner with no name is still that learner's (by id); the name is empty", async () => {
    const m = memoryStore([{ ...legacy(1), learner: { id: "b2" } }]);
    const t = setup(m.store, A);
    await settle();
    expect(t.calls).toEqual([]);
    expect(t.sink.getState().others).toEqual([{ id: "b2", name: "", count: 1 }]);
  });

  it("the count is read again after each drain (another tab may have added or sent some) and on refreshWaiting()", async () => {
    const m = memoryStore([of(B, 1)]);
    const t = setup(m.store, A);
    await settle();
    expect(t.sink.getState().others).toEqual([{ id: "b2", name: "บี", count: 1 }]);
    m.rows.set(`attempt|${uuid(2)}`, of(B, 2)); // another tab of B wrote one
    t.sink.sendAttempt(attempt(3));
    await settle();
    expect(sentIds(t.calls)).toEqual(["3"]);
    expect(t.sink.getState().others).toEqual([{ id: "b2", name: "บี", count: 2 }]);
    m.rows.clear(); // B signed in elsewhere on this device and sent them
    await t.sink.refreshWaiting();
    expect(t.sink.getState().others).toEqual([]);
  });

  it("discardAll (the learner's two-step discard on /settings) deletes only this learner's records, old ones included for local", async () => {
    const m = memoryStore([of(B, 1), legacy(2), of(LOCAL_LEARNER, 3)]);
    const t = setup(m.store, LOCAL_LEARNER, offline);
    await settle();
    t.sink.discardAll();
    await settle();
    expect(m.ops).toContain("clearLearner local");
    expect([...m.rows.keys()]).toEqual([`attempt|${uuid(1)}`]);
    expect(t.sink.getState().others).toEqual([{ id: "b2", name: "บี", count: 1 }]);
  });
});

// docs/plans/login-plan.md F.4, last row (PR 6): a removed learner's answers can never be sent again; the owner (and only the
// owner: the card shows the button to is_owner only) drops them from this device in two steps on /settings.
describe("discardOthers: the owner drops another learner's waiting records", () => {
  it("deletes only that learner's records, never sends them, and counts again; this learner's queue is untouched", async () => {
    const m = memoryStore([of(B, 1), of(A, 2), of(B, 3)]);
    const t = setup(m.store, A, offline);
    await settle();
    expect(t.sink.getState()).toMatchObject({ pending: 1, others: [{ id: "b2", count: 2 }] });
    t.sink.discardOthers("b2");
    await settle();
    expect(m.ops).toContain("clearLearner b2");
    expect([...m.rows.keys()]).toEqual([`attempt|${uuid(2)}`]);
    expect(t.sink.getState()).toMatchObject({ pending: 1, others: [] });
    expect(t.calls.flatMap((c) => c.body.attempts ?? []).map((a) => a.id.slice(-1))).not.toContain("1");
  });

  it("is never a way to drop this learner's own records (that is discardAll) or everyone's", async () => {
    const m = memoryStore([of(A, 1), of(B, 2)]);
    const t = setup(m.store, A, offline);
    await settle();
    t.sink.discardOthers("a1");
    t.sink.discardOthers("");
    await settle();
    expect(m.ops.filter((o) => o.startsWith("clearLearner"))).toEqual([]);
    expect(m.rows.size).toBe(2);
  });
});

describe("401 (wrong_learner or signed out): pause, never drop", () => {
  it("keeps every item and its record, sends nothing more until `online`, then sends them", async () => {
    const m = memoryStore();
    const t = setup(m.store, A, () => ({ status: 401, body: { error: "wrong_learner" } }));
    await settle();
    t.sink.sendAttempt(attempt(1));
    const done = t.sink.completeLesson(lessonReq);
    await settle();
    expect(await done).toEqual({ status: "queued" });
    expect(t.sink.getState()).toMatchObject({ pending: 2, status: "paused" });
    expect(m.rows.size).toBe(2);
    const sent = t.calls.length;
    await settle();
    expect(t.calls.length).toBe(sent);
    t.reply(allOk);
    t.online();
    await settle();
    expect(t.sink.getState().pending).toBe(0);
    expect(m.rows.size).toBe(0);
  });
});

describe("a 401 wrong_learner is visible", () => {
  it("getState().wrongLearner is true after the server refused the claim, false again once a request is accepted", async () => {
    const t = setup(memoryStore().store, A, () => ({ status: 401, body: { error: "wrong_learner" } }));
    await settle();
    expect(t.sink.getState().wrongLearner).toBe(false);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.sink.getState()).toMatchObject({ status: "paused", wrongLearner: true, pending: 1 });
    t.reply(allOk);
    t.online();
    await settle();
    expect(t.sink.getState()).toMatchObject({ wrongLearner: false, pending: 0 });
  });

  it("a completion refused the same way sets it too; a 401 for another reason (signed out) does not", async () => {
    const t = setup(memoryStore().store, A, () => ({ status: 401, body: { error: "wrong_learner" } }));
    await settle();
    await t.sink.completeLesson(lessonReq);
    expect(t.sink.getState().wrongLearner).toBe(true);
    const u = setup(memoryStore().store, A, () => ({ status: 401, body: { error: "signed_out" } }));
    await settle();
    u.sink.sendAttempt(attempt(1));
    await settle();
    expect(u.sink.getState()).toMatchObject({ status: "paused", wrongLearner: false });
  });
});

// The signed-out bar (docs/plans/login-plan.md F.4 "กลับมาออนไลน์แล้ว session หมด", L.7): the page learns from a 401
// signed_out that its session ended. The records stay; only an accepted request clears the flag.
describe("a 401 signed_out is visible", () => {
  it("getState().signedOut is true after a signed_out refusal; nothing is dropped; false again once a request is accepted", async () => {
    const m = memoryStore();
    const t = setup(m.store, A, () => ({ status: 401, body: { error: "signed_out" } }));
    await settle();
    expect(t.sink.getState().signedOut).toBe(false);
    t.sink.sendAttempt(attempt(1));
    const done = t.sink.completeLesson(lessonReq);
    await settle();
    expect(await done).toEqual({ status: "queued" });
    expect(t.sink.getState()).toMatchObject({ status: "paused", signedOut: true, wrongLearner: false, pending: 2 });
    expect(m.rows.size).toBe(2);
    t.reply(allOk);
    t.online();
    await settle();
    expect(t.sink.getState()).toMatchObject({ signedOut: false, pending: 0 });
    expect(m.rows.size).toBe(0);
  });

  it("being offline never sets it, and an offline spell after a signed_out keeps it (still signed out)", async () => {
    const t = setup(memoryStore().store, A, offline);
    await settle();
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.sink.getState().signedOut).toBe(false);
    t.reply(() => ({ status: 401, body: { error: "signed_out" } }));
    t.online();
    await settle();
    expect(t.sink.getState().signedOut).toBe(true);
    t.reply(offline);
    t.sink.sendAttempt(attempt(2));
    await settle();
    expect(t.sink.getState()).toMatchObject({ signedOut: true, pending: 2 });
  });

  it("signed_out and wrong_learner replace each other: the last refusal tells which; a 401 with no readable body sets neither; 403 changes nothing", async () => {
    const t = setup(memoryStore().store, A, () => ({ status: 401, body: { error: "wrong_learner" } }));
    await settle();
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.sink.getState()).toMatchObject({ wrongLearner: true, signedOut: false });
    t.reply(() => ({ status: 401, body: { error: "signed_out" } }));
    t.online();
    await settle();
    expect(t.sink.getState()).toMatchObject({ wrongLearner: false, signedOut: true });
    t.reply(() => ({ status: 403, body: { error: "forbidden" } }));
    t.online();
    await settle();
    expect(t.sink.getState()).toMatchObject({ wrongLearner: false, signedOut: true, status: "paused" });
    t.reply(() => ({ status: 401 }));
    t.online();
    await settle();
    expect(t.sink.getState()).toMatchObject({ wrongLearner: false, signedOut: false, pending: 1 });
  });

  it("getState().learnerName is the sink's learner (the bar names whose answers wait)", async () => {
    const t = setup(memoryStore().store, A);
    await settle();
    expect(t.sink.getState().learnerName).toBe("เอ");
  });
});

describe("dedupe ids keep working", () => {
  it("an item retried after a failure is sent again with the same id; answered `duplicate` it leaves the queue and the store", async () => {
    const m = memoryStore();
    const t = setup(m.store, A, () => ({ status: 503 }));
    await settle();
    t.sink.sendAttempt(attempt(1));
    await settle();
    t.reply((c) => ({ status: 200, body: { results: c.body.attempts!.map((a) => ({ id: a.id, status: "duplicate" })) } }));
    t.online();
    await settle();
    expect(t.calls.map((c) => c.body.attempts![0].id)).toEqual([uuid(1), uuid(1)]);
    expect(t.sink.getState().pending).toBe(0);
    expect(m.rows.size).toBe(0);
  });
});

describe("nobody signed in on this page (learner null)", () => {
  it("sends nothing, writes nothing, and counts every stored record as someone else's", async () => {
    const m = memoryStore([of(A, 1), legacy(2)]);
    const t = setup(m.store, null);
    await settle();
    t.sink.sendAttempt(attempt(3));
    t.online();
    await settle();
    expect(t.calls).toEqual([]);
    expect(m.ops.filter((o) => o.startsWith("put"))).toEqual([]);
    expect(m.rows.size).toBe(2);
    expect(t.sink.getState().others).toEqual([{ id: "a1", name: "เอ", count: 1 }, { id: "local", name: LOCAL_LEARNER.name, count: 1 }]);
  });
});
