import { afterEach, describe, expect, it, vi } from "vitest";
import { API, type AttemptInput, type CompleteCheckpointRequest, type CompleteCheckpointResponse, type CompleteLessonRequest, type CompleteLessonResponse, type CompletePracticeRequest, type CompletePracticeResponse } from "@/lib/attempts/contract";
import { API_SRS, type CompleteReviewRequest, type CompleteReviewResponse, type ReviewInput } from "@/lib/srs/contract";
import { API_BONUS, type LearnBonusRequest, type LearnBonusResponse } from "@/lib/bonus/contract";
import { API_REWARDS, type CheckInRequest, type CheckInResponse, type PieceRequest, type PieceResponse } from "@/lib/rewards/contract";
import { createHttpSink, getSyncSink } from "./http-sink";

type Reply = { status: number; body?: unknown; retryAfter?: string; notJson?: boolean } | Error | "hang";
type Call = { url: string; body: { attempts?: AttemptInput[] } & Partial<CompleteLessonRequest> & Partial<CompletePracticeRequest> };

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}
function attempt(n: number): AttemptInput {
  return {
    id: uuid(n), exerciseId: "d001-read-01", sessionId: uuid(9999), source: "lesson", attemptNo: 1,
    answer: { kind: "choices", selected: [0] }, createdAt: "2026-11-25T10:00:00.000Z",
  };
}
const completion: CompleteLessonRequest = { day: 1, sessionId: uuid(9999), completedAt: "2026-11-25T10:05:00.000Z" };
const completeResponse: CompleteLessonResponse = {
  progress: { day: 1, status: "done", score: 1, completedAt: completion.completedAt },
  streak: { current: 1, longest: 1 }, currentDay: 2, pendingCheckpoint: null,
};
const practiceReq: CompletePracticeRequest = { kind: "replay", day: 1, skill: null, sessionId: uuid(7777), completedAt: "2026-11-26T10:05:00.000Z" };
const practiceResponse: CompletePracticeResponse = {
  session: { sessionId: practiceReq.sessionId, day: 1, skill: null, score: 0.5, graded: 4 },
  lessonScore: 1, streak: { current: 1, longest: 1 }, countedForStreak: true,
};
const checkpointReq: CompleteCheckpointRequest = { afterDay: 30, sessionId: uuid(5555), completedAt: "2026-11-28T10:30:00.000Z" };
const checkpointResponse: CompleteCheckpointResponse = {
  result: {
    sessionId: checkpointReq.sessionId, afterDay: 30, score: 0.75, passed: true, completedAt: checkpointReq.completedAt, sitting: 1, best: 0.75,
    skills: [{ skill: "listening", weight: 100, score: 0.75, answered: 4, total: 4, selfOk: null }],
  },
  streak: { current: 1, longest: 1 }, nextDay: 31,
};
const created = (n: number) => ({ id: uuid(n), status: "created", correct: true, score: 1 });

/** A scripted fetch: each call takes the next reply (or `fallback`) and is recorded. */
function setup(replies: Reply[] = [], fallback?: (c: Call) => Reply) {
  const calls: Call[] = [];
  const queue = [...replies];
  const fetch = vi.fn(async (url: string, init: { body: string; signal?: AbortSignal }) => {
    const call = { url, body: JSON.parse(init.body) } as Call;
    calls.push(call);
    const r = queue.shift() ?? fallback?.(call) ?? { status: 200, body: {} };
    if (r === "hang") return new Promise<never>(() => {});
    if (r instanceof Error) throw r;
    return {
      status: r.status, ok: r.status >= 200 && r.status < 300,
      headers: { get: (n: string) => (n.toLowerCase() === "retry-after" ? (r.retryAfter ?? null) : null) },
      json: async () => {
        if (r.notJson) throw new SyntaxError("Unexpected token < in JSON");
        return r.body;
      },
    };
  });
  const timers: { fn: () => void; ms: number; id: number; live: boolean }[] = [];
  const target = new EventTarget();
  const clock = { ms: 0 };
  const sink = createHttpSink({
    fetch, eventTarget: target, baseDelayMs: 1000, maxDelayMs: 4000, requestTimeoutMs: 15_000, now: () => clock.ms,
    timers: {
      setTimeout: (fn, ms) => (timers.push({ fn, ms, id: timers.length + 1, live: true }), timers.length),
      clearTimeout: (id) => void (timers.find((t) => t.id === id)!.live = false),
    },
  });
  const live = () => timers.filter((t) => t.live);
  const runTimer = async () => {
    const t = live()[0];
    t.live = false;
    t.fn();
    await settle();
  };
  return { sink, calls, fetch, timers, live, runTimer, target, clock };
}
const settle = () => new Promise<void>((r) => setTimeout(r, 0));
const ids = (c: Call) => c.body.attempts!.map((a) => a.id);
const okFor = (...ns: number[]): Reply => ({ status: 200, body: { results: ns.map(created) } });

afterEach(() => vi.restoreAllMocks());

describe("createHttpSink: attempts", () => {
  it("posts to API.attempts as JSON in first-in first-out order, batching what was queued in the same tick", async () => {
    const t = setup([okFor(1, 2, 3)]);
    [1, 2, 3].forEach((n) => t.sink.sendAttempt(attempt(n)));
    expect(t.sink.pendingCount()).toBe(3);
    await settle();
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0].url).toBe(API.attempts);
    expect(ids(t.calls[0])).toEqual([uuid(1), uuid(2), uuid(3)]);
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("sends at most 50 per request, one request at a time, in order", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const t = setup([], (c) => ({ status: 200, body: { results: c.body.attempts!.map((a) => ({ id: a.id, status: "created", correct: true, score: 1 })) } }));
    const original = t.fetch.getMockImplementation()!;
    t.fetch.mockImplementation(async (...args) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await settle();
      const r = await original(...args);
      inFlight--;
      return r;
    });
    for (let n = 1; n <= 120; n++) t.sink.sendAttempt(attempt(n));
    await vi.waitFor(() => expect(t.sink.pendingCount()).toBe(0));
    expect(t.calls.map((c) => c.body.attempts!.length)).toEqual([50, 50, 20]);
    expect(t.calls.flatMap(ids)).toEqual(Array.from({ length: 120 }, (_, i) => uuid(i + 1)));
    expect(maxInFlight).toBe(1);
  });

  it("drops created, duplicate and rejected items and keeps one the server gave no usable status for", async () => {
    const t = setup([
      { status: 200, body: { results: [created(1), { id: uuid(2), status: "duplicate" }, { id: null, status: "rejected", reason: "invalid" }, { id: uuid(4), status: "weird" }] } },
      { status: 500 },
    ]);
    [1, 2, 3, 4].forEach((n) => t.sink.sendAttempt(attempt(n)));
    await settle();
    expect(t.sink.pendingCount()).toBe(1);
    await t.runTimer();
    expect(ids(t.calls[1])).toEqual([uuid(4)]);
  });

  it("S2: a 200 whose results do not line up with the batch loses nothing and is treated like a 5xx", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([{ status: 200, body: { results: [created(2), created(3)] } }, okFor(1, 2, 3)]);
    [1, 2, 3].forEach((n) => t.sink.sendAttempt(attempt(n)));
    await settle();
    expect(t.sink.pendingCount()).toBe(3);
    expect(t.live().map((x) => x.ms)).toEqual([1000]);
    expect(err).toHaveBeenCalledTimes(1);
    // same length but wrong ids
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("S2: a result whose id does not match its position is rejected as a whole", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([{ status: 200, body: { results: [created(2), created(1)] } }]);
    [1, 2].forEach((n) => t.sink.sendAttempt(attempt(n)));
    await settle();
    expect(t.sink.pendingCount()).toBe(2);
  });

  it("keeps items on 5xx, backs off, retries in the same order and loses nothing", async () => {
    const t = setup([{ status: 503 }, { status: 502 }, okFor(1, 2, 3)]);
    [1, 2, 3].forEach((n) => t.sink.sendAttempt(attempt(n)));
    await settle();
    expect(t.sink.pendingCount()).toBe(3);
    expect(t.live().map((x) => x.ms)).toEqual([1000]);
    t.sink.sendAttempt(attempt(4)); // queued during backoff: does not bypass it
    await settle();
    expect(t.calls).toHaveLength(1);
    await t.runTimer();
    expect(t.live().map((x) => x.ms)).toEqual([2000]);
    await t.runTimer();
    expect(t.calls.map(ids)).toEqual([
      [uuid(1), uuid(2), uuid(3)], [uuid(1), uuid(2), uuid(3), uuid(4)], [uuid(1), uuid(2), uuid(3), uuid(4)],
    ]);
  });

  it("caps the backoff", async () => {
    const t = setup([], () => ({ status: 500 }));
    t.sink.sendAttempt(attempt(1));
    await settle();
    for (let i = 0; i < 5; i++) await t.runTimer();
    expect(t.timers.filter((x) => x.ms !== 15_000).map((x) => x.ms)).toEqual([1000, 2000, 4000, 4000, 4000, 4000]);
  });

  it("on a network error pendingCount stays up, nothing throws, and it recovers on retry", async () => {
    const t = setup([new TypeError("Failed to fetch"), okFor(1)]);
    expect(() => t.sink.sendAttempt(attempt(1))).not.toThrow();
    await settle();
    expect(t.sink.pendingCount()).toBe(1);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("retries at once on the online event", async () => {
    const t = setup([new TypeError("offline"), okFor(1)]);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.live()).toHaveLength(1);
    t.target.dispatchEvent(new Event("online"));
    await settle();
    expect(t.sink.pendingCount()).toBe(0);
    expect(t.live()).toHaveLength(0);
  });

  it("drops a batch the server answers 400 and logs it instead of retrying forever", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([{ status: 400 }, okFor(2)]);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.sink.pendingCount()).toBe(0);
    expect(err).toHaveBeenCalled();
    expect(t.live()).toHaveLength(0);
    t.sink.sendAttempt(attempt(2));
    await settle();
    expect(t.calls.map(ids)).toEqual([[uuid(1)], [uuid(2)]]);
  });

  it("does not queue the same attempt id twice", async () => {
    const t = setup([new TypeError("x")]);
    t.sink.sendAttempt(attempt(1));
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(ids(t.calls[0])).toEqual([uuid(1)]);
    expect(t.sink.pendingCount()).toBe(1);
  });

  it("never sends an item twice in one request across retries", async () => {
    const t = setup([new TypeError("x"), new TypeError("x"), okFor(1, 2)]);
    t.sink.sendAttempt(attempt(1));
    t.sink.sendAttempt(attempt(2));
    await settle();
    await t.runTimer();
    await t.runTimer();
    for (const c of t.calls) expect(new Set(ids(c)).size).toBe(ids(c).length);
  });
});

describe("createHttpSink: completeLesson", () => {
  it("flushes earlier attempts first, then posts the completion and resolves done with the response", async () => {
    const t = setup([okFor(1, 2), { status: 200, body: completeResponse }]);
    t.sink.sendAttempt(attempt(1));
    t.sink.sendAttempt(attempt(2));
    const result = await t.sink.completeLesson(completion);
    expect(result).toEqual({ status: "done", response: completeResponse });
    expect(t.calls.map((c) => c.url)).toEqual([API.attempts, API.completeLesson]);
    expect(t.calls[1].body).toEqual(completion);
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("resolves queued when offline, keeps it pending, and sends it later after the attempts", async () => {
    const t = setup([new TypeError("offline"), okFor(1), { status: 200, body: completeResponse }]);
    t.sink.sendAttempt(attempt(1));
    const result = await t.sink.completeLesson(completion);
    expect(result).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(2);
    await t.runTimer();
    expect(t.calls.map((c) => c.url)).toEqual([API.attempts, API.attempts, API.completeLesson]);
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("resolves queued on 5xx for the completion itself and retries it", async () => {
    const t = setup([{ status: 500 }, { status: 200, body: completeResponse }]);
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(1);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("resolves rejected with 409 and drops it", async () => {
    const t = setup([{ status: 409 }]);
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "rejected", code: 409 });
    expect(t.sink.pendingCount()).toBe(0);
    expect(t.live()).toHaveLength(0);
  });

  it("resolves rejected with 400 and drops it", async () => {
    const t = setup([{ status: 400 }]);
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "rejected", code: 400 });
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("does not send attempts queued after a completion before it, and does not batch across it", async () => {
    const t = setup([okFor(1), { status: 200, body: completeResponse }, okFor(2)]);
    t.sink.sendAttempt(attempt(1));
    const p = t.sink.completeLesson(completion);
    t.sink.sendAttempt(attempt(2));
    await p;
    await settle();
    expect(t.calls.map((c) => (c.url === API.attempts ? ids(c) : "complete"))).toEqual([[uuid(1)], "complete", [uuid(2)]]);
  });

  it("holds later attempts behind a completion that cannot be sent yet", async () => {
    const t = setup([{ status: 500 }, { status: 200, body: completeResponse }, okFor(2)]);
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "queued" });
    t.sink.sendAttempt(attempt(2));
    await settle();
    expect(t.calls).toHaveLength(1);
    await t.runTimer();
    await settle();
    expect(t.calls.map((c) => (c.url === API.attempts ? ids(c) : "complete"))).toEqual(["complete", "complete", [uuid(2)]]);
  });

  it("makes an immediate attempt even while a backoff timer is waiting", async () => {
    const t = setup([{ status: 500 }, { status: 200, body: completeResponse }]);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.live()).toHaveLength(1);
    // attempt 1 is still pending, completion makes one flush attempt: attempts first (500 again) then queued
    t.fetch.mockImplementationOnce(async () => ({ status: 500, ok: false, headers: { get: () => null }, json: async () => ({}) }));
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "queued" });
    expect(t.live()).toHaveLength(1);
  });
});

describe("createHttpSink: subscribe", () => {
  it("notifies on every change (queue and status) and can unsubscribe", async () => {
    const t = setup([okFor(1)]);
    const cb = vi.fn();
    const off = t.sink.subscribe(cb);
    t.sink.sendAttempt(attempt(1));
    expect(cb).toHaveBeenCalledTimes(1);
    await settle();
    expect(cb.mock.calls.length).toBeGreaterThanOrEqual(3); // sending, dropped, idle
    off();
    const n = cb.mock.calls.length;
    t.sink.sendAttempt(attempt(2));
    await settle();
    expect(cb).toHaveBeenCalledTimes(n);
  });

  it("survives a throwing subscriber", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([okFor(1)]);
    t.sink.subscribe(() => {
      throw new Error("boom");
    });
    expect(() => t.sink.sendAttempt(attempt(1))).not.toThrow();
    await settle();
    expect(t.sink.pendingCount()).toBe(0);
  });
});

describe("createHttpSink: robustness", () => {
  it("never throws when fetch rejects or the body is not JSON", async () => {
    const t = setup([new Error("boom")]);
    expect(() => t.sink.sendAttempt(attempt(1))).not.toThrow();
    await expect(t.sink.completeLesson(completion)).resolves.toEqual({ status: "queued" });
  });

  it("uses the global fetch by default", async () => {
    const f = vi.fn(async () => ({ status: 200, ok: true, json: async () => ({ results: [created(1)] }) }));
    vi.stubGlobal("fetch", f);
    const sink = createHttpSink();
    sink.sendAttempt(attempt(1));
    await vi.waitFor(() => expect(sink.pendingCount()).toBe(0));
    expect(f).toHaveBeenCalledWith(API.attempts, expect.objectContaining({ method: "POST" }));
    vi.unstubAllGlobals();
  });
});

describe("createHttpSink: request timeout (M1)", () => {
  it("a fetch that never resolves times out: completeLesson resolves queued and later sends are not blocked", async () => {
    const t = setup(["hang", { status: 200, body: completeResponse }, okFor(1)]);
    const p = t.sink.completeLesson(completion);
    await settle();
    expect(t.live().map((x) => x.ms)).toEqual([15_000]);
    t.live()[0].fn(); // the timeout fires
    expect(await p).toEqual({ status: "queued" });
    expect(t.sink.getState().status).toBe("retrying");
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("passes an abort signal to fetch and aborts it on timeout", async () => {
    const t = setup(["hang"]);
    t.sink.sendAttempt(attempt(1));
    await settle();
    const signal = (t.fetch.mock.calls[0] as unknown as [string, { signal: AbortSignal }])[1].signal;
    expect(signal.aborted).toBe(false);
    t.live()[0].fn();
    await settle();
    expect(signal.aborted).toBe(true);
    expect(t.sink.pendingCount()).toBe(1);
  });
});

describe("createHttpSink: status rules (S3)", () => {
  it.each([408, 429, 500, 503])("%i keeps the items and retries with backoff", async (status) => {
    const t = setup([{ status }, okFor(1)]);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.live().map((x) => x.ms)).toEqual([1000]);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("429 honours Retry-After seconds, capped at the max delay", async () => {
    const t = setup([{ status: 429, retryAfter: "3" }, { status: 429, retryAfter: "99" }, okFor(1)]);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.live().map((x) => x.ms)).toEqual([3000]);
    await t.runTimer();
    expect(t.live().map((x) => x.ms)).toEqual([4000]);
  });

  it.each([401, 403])("%i keeps the items and pauses: no timer until online, a new enqueue or a new sink", async (status) => {
    const t = setup([{ status }, okFor(1), { status }, okFor(1, 2)]);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.sink.pendingCount()).toBe(1);
    expect(t.live()).toHaveLength(0);
    expect(t.sink.getState().status).toBe("paused");
    t.target.dispatchEvent(new Event("online"));
    await settle();
    expect(t.sink.pendingCount()).toBe(0);
    expect(t.sink.getState().status).toBe("idle");
    // a new enqueue also resumes
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.sink.getState().status).toBe("paused");
    t.sink.sendAttempt(attempt(2));
    await settle();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("413 halves the batch for the retry, and drops a single item that is still too large", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([{ status: 413 }, { status: 413 }, { status: 413 }, okFor(2), okFor(3), okFor(4)]);
    [1, 2, 3, 4].forEach((n) => t.sink.sendAttempt(attempt(n)));
    await settle();
    expect(t.calls.map((c) => ids(c).length)).toEqual([4, 2, 1, 1, 1, 1]); // the smaller size sticks
    expect(t.calls.map(ids)[3]).toEqual([uuid(2)]);
    expect(err).toHaveBeenCalledTimes(1); // item 1 dropped
    expect(t.sink.pendingCount()).toBe(0);
  });

  it.each([404, 422])("any other 4xx (%i) on attempts drops the batch and logs", async (status) => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([{ status }]);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.sink.pendingCount()).toBe(0);
    expect(err).toHaveBeenCalled();
    expect(t.live()).toHaveLength(0);
  });

  it("any other 4xx on a completion settles rejected 400 and drops it", async () => {
    const t = setup([{ status: 422 }]);
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "rejected", code: 400 });
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("401 on a completion keeps it queued and paused", async () => {
    const t = setup([{ status: 401 }]);
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(1);
    expect(t.live()).toHaveLength(0);
    expect(t.sink.getState().status).toBe("paused");
  });
});

describe("createHttpSink: S4-S6", () => {
  it("S5: a 200 whose body is not JSON keeps the items and retries", async () => {
    const t = setup([{ status: 200, notJson: true }, okFor(1)]);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.sink.pendingCount()).toBe(1);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("S6: a completion 200 with a malformed body is treated as a server error", async () => {
    const t = setup([{ status: 200, body: { nope: true } }, { status: 200, body: completeResponse }]);
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(1);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("S6: a second completeLesson for the same day and session returns the same promise and sends once", async () => {
    const t = setup([{ status: 200, body: completeResponse }]);
    const p1 = t.sink.completeLesson(completion);
    const p2 = t.sink.completeLesson({ ...completion });
    expect(p2).toBe(p1);
    await p1;
    expect(t.calls.filter((c) => c.url === API.completeLesson)).toHaveLength(1);
  });

  it("S6: getState reports pending counts and the status through the whole cycle", async () => {
    const t = setup([{ status: 500 }, okFor(1)]);
    expect(t.sink.getState()).toEqual({ pending: 0, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, pendingCheckIns: 0, pendingPieces: 0, status: "idle", oldestAt: null, others: [], unreadable: 0, wrongLearner: false, signedOut: false, learnerName: "เจ้าของแอป" });
    const seen: string[] = [];
    t.sink.subscribe(() => seen.push(t.sink.getState().status));
    t.sink.sendAttempt(attempt(1));
    void t.sink.completeLesson(completion);
    await settle();
    expect(t.sink.getState()).toEqual({ pending: 2, pendingAttempts: 1, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, pendingCheckIns: 0, pendingPieces: 0, status: "retrying", oldestAt: 0, others: [], unreadable: 0, wrongLearner: false, signedOut: false, learnerName: "เจ้าของแอป" });
    expect(seen).toContain("sending");
    expect(seen).toContain("retrying");
  });

  it("S4: dispose removes the online listener and clears timers", async () => {
    const t = setup([new TypeError("x"), okFor(1)]);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(t.live()).toHaveLength(1);
    t.sink.dispose();
    expect(t.live()).toHaveLength(0);
    t.target.dispatchEvent(new Event("online"));
    await settle();
    expect(t.calls).toHaveLength(1);
  });

  it("S4: getSyncSink returns one shared instance", () => {
    expect(getSyncSink()).toBe(getSyncSink());
    getSyncSink().dispose();
  });
});

describe("createHttpSink: completePractice", () => {
  const practiceAttempt = (n: number): AttemptInput => ({ ...attempt(n), source: "practice", sessionId: practiceReq.sessionId });

  it("flushes earlier attempts first (FIFO), then posts to API.completePractice and resolves done", async () => {
    const t = setup([okFor(1, 2), { status: 200, body: practiceResponse }]);
    t.sink.sendAttempt(practiceAttempt(1));
    t.sink.sendAttempt(practiceAttempt(2));
    const result = await t.sink.completePractice(practiceReq);
    expect(result).toEqual({ status: "done", response: practiceResponse });
    expect(t.calls.map((c) => c.url)).toEqual([API.attempts, API.completePractice]);
    expect(t.calls[1].body).toEqual(practiceReq);
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("does not send attempts queued after it before it", async () => {
    const t = setup([new TypeError("offline"), okFor(1), { status: 200, body: practiceResponse }, okFor(3)]);
    t.sink.sendAttempt(practiceAttempt(1));
    expect(await t.sink.completePractice(practiceReq)).toEqual({ status: "queued" });
    t.sink.sendAttempt(practiceAttempt(3));
    await t.runTimer();
    expect(t.calls.map((c) => c.url)).toEqual([API.attempts, API.attempts, API.completePractice, API.attempts]);
  });

  it("409 settles rejected 409 and 400 settles rejected 400 (dropped from the queue)", async () => {
    const a = setup([{ status: 409, body: { error: "not_replayable" } }]);
    expect(await a.sink.completePractice(practiceReq)).toEqual({ status: "rejected", code: 409, error: "not_replayable" });
    expect(a.sink.pendingCount()).toBe(0);
    const b = setup([{ status: 400 }]);
    expect(await b.sink.completePractice(practiceReq)).toEqual({ status: "rejected", code: 400 });
  });

  it("5xx resolves queued and keeps it pending until a retry succeeds", async () => {
    const t = setup([{ status: 500 }, { status: 200, body: practiceResponse }]);
    expect(await t.sink.completePractice(practiceReq)).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(1);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("a 200 with the wrong shape (a lesson completion body) is retried, not accepted", async () => {
    const t = setup([{ status: 200, body: completeResponse }, { status: 200, body: practiceResponse }]);
    expect(await t.sink.completePractice(practiceReq)).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(1);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("a lesson completion body shape check is not loosened: a practice body is not a lesson completion", async () => {
    const t = setup([{ status: 200, body: practiceResponse }]);
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "queued" });
  });

  it("a second completePractice for the same session returns the same promise and sends once", async () => {
    const t = setup([{ status: 200, body: practiceResponse }]);
    const p1 = t.sink.completePractice(practiceReq);
    const p2 = t.sink.completePractice({ ...practiceReq });
    expect(p2).toBe(p1);
    await p1;
    expect(t.calls.filter((c) => c.url === API.completePractice)).toHaveLength(1);
  });

  it("a practice set (kind set, no day) is posted to the same endpoint and sent once per session", async () => {
    const setReq: CompletePracticeRequest = { kind: "set", skill: "reading", date: "2026-12-08", n: 2, sessionId: uuid(8888), completedAt: "2026-12-08T10:05:00.000Z" };
    const setResponse: CompletePracticeResponse = { ...practiceResponse, session: { sessionId: setReq.sessionId, day: null, skill: "reading", score: 1, graded: 3 }, lessonScore: null };
    const t = setup([{ status: 200, body: setResponse }]);
    const p1 = t.sink.completePractice(setReq);
    expect(t.sink.completePractice({ ...setReq })).toBe(p1);
    expect(await p1).toEqual({ status: "done", response: setResponse });
    expect(t.calls.map((c) => [c.url, c.body])).toEqual([[API.completePractice, setReq]]);
  });

  it("a lesson completion and a practice completion with the same sessionId are different entries", async () => {
    const t = setup([{ status: 200, body: completeResponse }, { status: 200, body: practiceResponse }]);
    const shared = practiceReq.sessionId;
    const p1 = t.sink.completeLesson({ ...completion, sessionId: shared });
    const p2 = t.sink.completePractice(practiceReq);
    expect(p2).not.toBe(p1);
    await Promise.all([p1, p2]);
    expect(t.calls.map((c) => c.url)).toEqual([API.completeLesson, API.completePractice]);
  });

  it("401 pauses without dropping it", async () => {
    const t = setup([{ status: 401 }]);
    expect(await t.sink.completePractice(practiceReq)).toEqual({ status: "queued" });
    expect(t.sink.getState().status).toBe("paused");
    expect(t.sink.pendingCount()).toBe(1);
  });
});

describe("createHttpSink: reviews (vocabulary review)", () => {
  const review = (n: number): ReviewInput => ({
    id: uuid(n), sessionId: uuid(8888), vocabId: "v-hello", direction: n % 2 ? "en_th" : "th_en", rating: 3, reviewedAt: "2026-11-26T10:00:00.000Z",
  });
  const reviewCompletion: CompleteReviewRequest = { sessionId: uuid(8888), startedAt: "2026-11-26T10:00:00.000Z", completedAt: "2026-11-26T10:05:00.000Z" };
  const reviewCompleteResponse: CompleteReviewResponse = {
    sessionDate: "2026-11-26", reviewed: 2, remainingDue: 0, streak: { current: 1, longest: 1 }, countedForStreak: true,
  };
  const wire = { due: "2026-11-27T10:00:00.000Z", lastReview: "2026-11-26T10:00:00.000Z", stability: 2.3, difficulty: 2.1, scheduledDays: 1, learningSteps: 0, elapsedDays: 0, reps: 1, lapses: 0, state: 2 };
  const createdReview = (n: number) => ({ id: uuid(n), status: "created", card: wire });
  const reviewsOf = (c: Call) => ((c.body as unknown as { reviews: ReviewInput[] }).reviews ?? []).map((r) => r.id);
  const kindOf = (c: Call) => (c.url === API_SRS.reviews ? reviewsOf(c) : c.url === API_SRS.completeReview ? "review-complete" : c.url === API.attempts ? ids(c) : "other");

  it("posts reviews to API_SRS.reviews as { reviews: [...] }, in order, in one batch", async () => {
    const t = setup([{ status: 200, body: { results: [1, 2, 3].map(createdReview) } }]);
    [1, 2, 3].forEach((n) => t.sink.sendReview(review(n)));
    expect(t.sink.pendingCount()).toBe(3);
    await settle();
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0].url).toBe(API_SRS.reviews);
    expect(reviewsOf(t.calls[0])).toEqual([uuid(1), uuid(2), uuid(3)]);
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("does not mix attempts and reviews in one request; first in, first out across the two kinds", async () => {
    const t = setup([okFor(1), { status: 200, body: { results: [createdReview(2)] } }, okFor(3)]);
    t.sink.sendAttempt(attempt(1));
    t.sink.sendReview(review(2));
    t.sink.sendAttempt(attempt(3));
    await settle();
    expect(t.calls.map(kindOf)).toEqual([[uuid(1)], [uuid(2)], [uuid(3)]]);
  });

  it("does not queue the same review id twice", async () => {
    const t = setup([{ status: 200, body: { results: [createdReview(1)] } }]);
    t.sink.sendReview(review(1));
    t.sink.sendReview(review(1));
    expect(t.sink.pendingCount()).toBe(1);
    await settle();
    expect(reviewsOf(t.calls[0])).toEqual([uuid(1)]);
  });

  it("an attempt and a review with the same id are different entries", async () => {
    const t = setup([okFor(1), { status: 200, body: { results: [createdReview(1)] } }]);
    t.sink.sendAttempt(attempt(1));
    t.sink.sendReview(review(1));
    expect(t.sink.pendingCount()).toBe(2);
    await settle();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("drops created, duplicate and rejected reviews, and keeps one with no usable status", async () => {
    const t = setup([
      { status: 200, body: { results: [{ id: uuid(1), status: "duplicate", card: wire }, { id: uuid(2), status: "rejected", reason: "not_taught" }, { id: uuid(3) }] } },
    ]);
    [1, 2, 3].forEach((n) => t.sink.sendReview(review(n)));
    await settle();
    expect(t.sink.pendingCount()).toBe(1);
    expect(t.live()).toHaveLength(1);
  });

  it("5xx keeps every review, backs off, then retries in the same order", async () => {
    const t = setup([{ status: 503 }, { status: 200, body: { results: [1, 2].map(createdReview) } }]);
    t.sink.sendReview(review(1));
    t.sink.sendReview(review(2));
    await settle();
    expect(t.sink.pendingCount()).toBe(2);
    expect(t.live()[0].ms).toBe(1000);
    await t.runTimer();
    expect(t.calls.map(kindOf)).toEqual([[uuid(1), uuid(2)], [uuid(1), uuid(2)]]);
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("a 200 whose results do not line up is treated as a server error and loses nothing", async () => {
    const t = setup([{ status: 200, body: { results: [createdReview(9)] } }]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    t.sink.sendReview(review(1));
    await settle();
    expect(t.sink.pendingCount()).toBe(1);
  });

  it("413 halves the batch; another 4xx drops the batch and logs", async () => {
    const t = setup([{ status: 413 }, { status: 200, body: { results: [createdReview(1)] } }, { status: 400 }]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    t.sink.sendReview(review(1));
    t.sink.sendReview(review(2));
    await settle();
    expect(t.calls.map(kindOf)).toEqual([[uuid(1), uuid(2)], [uuid(1)], [uuid(2)]]);
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("completeReview waits for earlier reviews, posts to API_SRS.completeReview and resolves done", async () => {
    const t = setup([{ status: 200, body: { results: [1, 2].map(createdReview) } }, { status: 200, body: reviewCompleteResponse }]);
    t.sink.sendReview(review(1));
    t.sink.sendReview(review(2));
    const r = await t.sink.completeReview(reviewCompletion);
    expect(r).toEqual({ status: "done", response: reviewCompleteResponse });
    expect(t.calls.map(kindOf)).toEqual([[uuid(1), uuid(2)], "review-complete"]);
    expect(t.calls[1].body).toEqual(reviewCompletion);
  });

  it("reviews queued after a completion are not sent before it", async () => {
    const t = setup([{ status: 200, body: { results: [createdReview(1)] } }, { status: 200, body: reviewCompleteResponse }, { status: 200, body: { results: [createdReview(2)] } }]);
    t.sink.sendReview(review(1));
    const p = t.sink.completeReview(reviewCompletion);
    t.sink.sendReview(review(2));
    await p;
    await settle();
    expect(t.calls.map(kindOf)).toEqual([[uuid(1)], "review-complete", [uuid(2)]]);
  });

  it("completion 409 settles rejected 409 and 400 settles rejected 400, both dropped", async () => {
    const a = setup([{ status: 409 }]);
    expect(await a.sink.completeReview(reviewCompletion)).toEqual({ status: "rejected", code: 409 });
    expect(a.sink.pendingCount()).toBe(0);
    const b = setup([{ status: 400 }]);
    expect(await b.sink.completeReview(reviewCompletion)).toEqual({ status: "rejected", code: 400 });
  });

  it("completion on 5xx resolves queued, stays pending, and is retried", async () => {
    const t = setup([{ status: 500 }, { status: 200, body: reviewCompleteResponse }]);
    expect(await t.sink.completeReview(reviewCompletion)).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(1);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("a completion body of the wrong shape (a lesson or practice one) is retried, not accepted", async () => {
    const t = setup([{ status: 200, body: completeResponse }]);
    expect(await t.sink.completeReview(reviewCompletion)).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(1);
  });

  it("a review completion body is not accepted by the lesson or practice completion", async () => {
    const t = setup([{ status: 200, body: reviewCompleteResponse }]);
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "queued" });
    const u = setup([{ status: 200, body: reviewCompleteResponse }]);
    expect(await u.sink.completePractice(practiceReq)).toEqual({ status: "queued" });
  });

  it("a second completeReview for the same session returns the same promise and sends once", async () => {
    const t = setup([{ status: 200, body: reviewCompleteResponse }]);
    const p1 = t.sink.completeReview(reviewCompletion);
    const p2 = t.sink.completeReview(reviewCompletion);
    expect(p2).toBe(p1);
    await p1;
    expect(t.calls).toHaveLength(1);
  });

  it("getState counts pending reviews separately and leaves pendingAttempts alone", async () => {
    const t = setup([{ status: 500 }]);
    t.sink.sendAttempt(attempt(1));
    t.sink.sendReview(review(2));
    expect(t.sink.getState()).toMatchObject({ pending: 2, pendingAttempts: 1, pendingReviews: 1 });
  });

  it("getState counts a waiting review completion by itself: a lesson or practice completion is not one", async () => {
    const t = setup([{ status: 500 }]);
    void t.sink.completeLesson(completion);
    expect(t.sink.getState()).toMatchObject({ pending: 1, pendingReviewCompletions: 0 });
    void t.sink.completeReview(reviewCompletion);
    expect(t.sink.getState()).toMatchObject({ pending: 2, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 1 });
  });

  it("401 on reviews keeps them and pauses", async () => {
    const t = setup([{ status: 401 }]);
    t.sink.sendReview(review(1));
    await settle();
    expect(t.sink.pendingCount()).toBe(1);
    expect(t.sink.getState().status).toBe("paused");
  });
});

// The page needs the server's card for each review (docs/plans/vocab-review-plan.md 4.4 item 13): onReviewResult.
// Decision: a batch the sink drops without an answer (4xx other than 401/403/408/429, or a 413 for one item) delivers
// `rejected` / `invalid` for each of its reviews, so the page can drop those cards instead of waiting for a card that never comes.
describe("createHttpSink: onReviewResult", () => {
  const review = (n: number): ReviewInput => ({
    id: uuid(n), sessionId: uuid(8888), vocabId: "v-hello", direction: "en_th", rating: 3, reviewedAt: "2026-11-26T10:00:00.000Z",
  });
  const wire = (stability: number) => ({ due: "2026-11-27T10:00:00.000Z", lastReview: "2026-11-26T10:00:00.000Z", stability, difficulty: 2.1, scheduledDays: 1, learningSteps: 0, elapsedDays: 0, reps: 1, lapses: 0, state: 2 });
  const createdReview = (n: number) => ({ id: uuid(n), status: "created", card: wire(n) });
  const listen = (t: ReturnType<typeof setup>) => {
    const got: unknown[] = [];
    const off = t.sink.onReviewResult((r) => got.push(r));
    return { got, off };
  };

  it("delivers one result per settled review, in order, with the server's card (created and duplicate)", async () => {
    const t = setup([{ status: 200, body: { results: [createdReview(1), { id: uuid(2), status: "duplicate", card: wire(2) }, createdReview(3)] } }]);
    const { got } = listen(t);
    [1, 2, 3].forEach((n) => t.sink.sendReview(review(n)));
    await settle();
    expect(got).toEqual([
      { id: uuid(1), status: "created", card: wire(1) },
      { id: uuid(2), status: "duplicate", card: wire(2) },
      { id: uuid(3), status: "created", card: wire(3) },
    ]);
  });

  it("delivers rejected with its reason and the id of the review even when the server answered id null", async () => {
    const t = setup([{ status: 200, body: { results: [{ id: uuid(1), status: "rejected", reason: "not_taught" }, { id: null, status: "rejected", reason: "invalid" }] } }]);
    const { got } = listen(t);
    t.sink.sendReview(review(1));
    t.sink.sendReview(review(2));
    await settle();
    expect(got).toEqual([
      { id: uuid(1), status: "rejected", reason: "not_taught" },
      { id: uuid(2), status: "rejected", reason: "invalid" },
    ]);
  });

  it("delivers nothing for a review that stays queued (no usable status, 5xx) and each result once, even after a retry", async () => {
    const t = setup([{ status: 200, body: { results: [createdReview(1), { id: uuid(2) }] } }, { status: 200, body: { results: [createdReview(2)] } }]);
    const { got } = listen(t);
    t.sink.sendReview(review(1));
    t.sink.sendReview(review(2));
    await settle();
    expect(got).toHaveLength(1);
    await t.runTimer();
    expect(got.map((r) => (r as { id: string }).id)).toEqual([uuid(1), uuid(2)]);
  });

  it("delivers nothing for attempts, and nothing for a 5xx", async () => {
    const t = setup([okFor(1), { status: 503 }]);
    const { got } = listen(t);
    t.sink.sendAttempt(attempt(1));
    await settle();
    t.sink.sendReview(review(2));
    await settle();
    expect(got).toEqual([]);
  });

  it("a dropped batch (400) delivers rejected/invalid for each review in it", async () => {
    const t = setup([{ status: 400 }]);
    const { got } = listen(t);
    t.sink.sendReview(review(1));
    t.sink.sendReview(review(2));
    await settle();
    expect(got).toEqual([{ id: uuid(1), status: "rejected", reason: "invalid" }, { id: uuid(2), status: "rejected", reason: "invalid" }]);
  });

  it("unsubscribe stops delivery; several listeners all hear; a throwing listener does not stop the others or the queue", async () => {
    const t = setup([{ status: 200, body: { results: [createdReview(1)] } }, { status: 200, body: { results: [createdReview(2)] } }]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const a = listen(t);
    const b = listen(t);
    t.sink.onReviewResult(() => { throw new Error("boom"); });
    t.sink.sendReview(review(1));
    await settle();
    a.off();
    t.sink.sendReview(review(2));
    await settle();
    expect(a.got).toHaveLength(1);
    expect(b.got).toHaveLength(2);
    expect(t.sink.pendingCount()).toBe(0);
  });
});

describe("createHttpSink: completeCheckpoint", () => {
  const cpAttempt = (n: number): AttemptInput => ({ ...attempt(n), exerciseId: "c030-listen-01", source: "checkpoint", sessionId: checkpointReq.sessionId });

  it("flushes earlier attempts first (FIFO), then posts to API.completeCheckpoint and resolves done", async () => {
    const t = setup([okFor(1, 2), { status: 200, body: checkpointResponse }]);
    t.sink.sendAttempt(cpAttempt(1));
    t.sink.sendAttempt(cpAttempt(2));
    expect(await t.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "done", response: checkpointResponse });
    expect(t.calls.map((c) => c.url)).toEqual([API.attempts, API.completeCheckpoint]);
    expect(t.calls[1].body).toEqual(checkpointReq);
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("does not send attempts queued after it before it", async () => {
    const t = setup([new TypeError("offline"), okFor(1), { status: 200, body: checkpointResponse }, okFor(3)]);
    t.sink.sendAttempt(cpAttempt(1));
    expect(await t.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "queued" });
    t.sink.sendAttempt(cpAttempt(3));
    await t.runTimer();
    expect(t.calls.map((c) => c.url)).toEqual([API.attempts, API.attempts, API.completeCheckpoint, API.attempts]);
  });

  it("409 (not_completable) settles rejected 409, 400 settles rejected 400; both leave the queue", async () => {
    const a = setup([{ status: 409, body: { error: "not_completable" } }]);
    expect(await a.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "rejected", code: 409, error: "not_completable" });
    expect(a.sink.pendingCount()).toBe(0);
    const b = setup([{ status: 400 }]);
    expect(await b.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "rejected", code: 400 });
  });

  it("5xx resolves queued and keeps it pending until a retry succeeds", async () => {
    const t = setup([{ status: 500 }, { status: 200, body: checkpointResponse }]);
    expect(await t.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(1);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("a 200 whose body is another completion (lesson or practice) is retried, not accepted", async () => {
    const t = setup([{ status: 200, body: completeResponse }, { status: 200, body: practiceResponse }, { status: 200, body: checkpointResponse }]);
    expect(await t.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "queued" });
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(1);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("a checkpoint body is not accepted as a lesson or practice completion, nor one whose skills is not an array", async () => {
    const a = setup([{ status: 200, body: checkpointResponse }]);
    expect(await a.sink.completeLesson(completion)).toEqual({ status: "queued" });
    const b = setup([{ status: 200, body: checkpointResponse }]);
    expect(await b.sink.completePractice(practiceReq)).toEqual({ status: "queued" });
    const c = setup([{ status: 200, body: { ...checkpointResponse, result: { ...checkpointResponse.result, skills: "x" } } }]);
    expect(await c.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "queued" });
    const d = setup([{ status: 200, body: { result: checkpointResponse.result } }]);
    expect(await d.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "queued" });
  });

  it("a second completeCheckpoint for the same afterDay and session returns the same promise and sends once (idempotent by sessionId)", async () => {
    const t = setup([{ status: 200, body: checkpointResponse }]);
    const p1 = t.sink.completeCheckpoint(checkpointReq);
    const p2 = t.sink.completeCheckpoint({ ...checkpointReq });
    expect(p2).toBe(p1);
    await p1;
    expect(t.calls.filter((c) => c.url === API.completeCheckpoint)).toHaveLength(1);
  });

  it("the same sessionId as a lesson or practice completion is a different entry", async () => {
    const t = setup([{ status: 200, body: completeResponse }, { status: 200, body: checkpointResponse }]);
    const p1 = t.sink.completeLesson({ ...completion, sessionId: checkpointReq.sessionId });
    const p2 = t.sink.completeCheckpoint(checkpointReq);
    expect(p2).not.toBe(p1);
    await Promise.all([p1, p2]);
    expect(t.calls.map((c) => c.url)).toEqual([API.completeLesson, API.completeCheckpoint]);
  });

  it("the same session for another checkpoint day is a different entry", async () => {
    const t = setup([{ status: 200, body: checkpointResponse }, { status: 200, body: checkpointResponse }]);
    const p1 = t.sink.completeCheckpoint(checkpointReq);
    const p2 = t.sink.completeCheckpoint({ ...checkpointReq, afterDay: 60 });
    expect(p2).not.toBe(p1);
    await Promise.all([p1, p2]);
  });

  it("401 pauses without dropping it", async () => {
    const t = setup([{ status: 401 }]);
    expect(await t.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "queued" });
    expect(t.sink.getState().status).toBe("paused");
    expect(t.sink.pendingCount()).toBe(1);
  });
});

describe("createHttpSink: checkpoint attempt results carry no grade", () => {
  it("a 200 whose results are only { id, status } settles the attempts (created, duplicate, rejected already_answered)", async () => {
    const t = setup([{ status: 200, body: { results: [{ id: uuid(1), status: "created" }, { id: uuid(2), status: "duplicate" }, { id: uuid(3), status: "rejected", reason: "already_answered" }] } }]);
    for (const n of [1, 2, 3]) t.sink.sendAttempt({ ...attempt(n), exerciseId: "c030-listen-01", source: "checkpoint" });
    await Promise.resolve();
    await vi.waitFor(() => expect(t.sink.pendingCount()).toBe(0));
    expect(t.calls).toHaveLength(1);
  });
});

describe("createHttpSink: a rejected completion carries the server's error code", () => {
  it("409 retake_tomorrow reaches the caller as error, 409 not_completable too; a 400 or an unreadable body has no error", async () => {
    const a = setup([{ status: 409, body: { error: "retake_tomorrow" } }]);
    expect(await a.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "rejected", code: 409, error: "retake_tomorrow" });
    const b = setup([{ status: 409, body: { error: "not_completable" } }]);
    expect(await b.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "rejected", code: 409, error: "not_completable" });
    const c = setup([{ status: 409, notJson: true }]);
    expect(await c.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "rejected", code: 409 });
    const d = setup([{ status: 400, body: { error: "invalid_body" } }]);
    expect(await d.sink.completeCheckpoint(checkpointReq)).toEqual({ status: "rejected", code: 400, error: "invalid_body" });
    expect(a.sink.pendingCount() + b.sink.pendingCount() + c.sink.pendingCount()).toBe(0);
  });
});

describe("learnBonus (POST /api/bonus/learn through the queue)", () => {
  const learnReq: LearnBonusRequest = { id: uuid(4242), level: "A1", vocabIds: ["v-afraid", "v-become"], learnedAt: "2026-11-28T10:30:00.000Z" };
  const learnResponse: LearnBonusResponse = { level: "A1", created: 4, learned: 2, total: 100 };

  it("waits for earlier items, posts the request to API_BONUS.learn and resolves done", async () => {
    const t = setup([okFor(1), { status: 200, body: learnResponse }]);
    t.sink.sendAttempt(attempt(1));
    expect(await t.sink.learnBonus(learnReq)).toEqual({ status: "done", response: learnResponse });
    expect(t.calls.map((c) => c.url)).toEqual([API.attempts, API_BONUS.learn]);
    expect(t.calls[1].body).toEqual(learnReq);
  });
  it("the same request id twice is queued once; offline it resolves queued and is sent later; a 409 settles rejected with the code", async () => {
    const t = setup([new Error("offline"), { status: 200, body: learnResponse }]);
    const p1 = t.sink.learnBonus(learnReq);
    expect(t.sink.learnBonus(learnReq)).toBe(p1);
    expect(await p1).toEqual({ status: "queued" });
    expect(t.sink.getState()).toMatchObject({ pending: 1, pendingBonus: 1, pendingReviewCompletions: 0 });
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
    const u = setup([{ status: 409, body: { error: "locked_deck" } }]);
    expect(await u.sink.learnBonus(learnReq)).toEqual({ status: "rejected", code: 409, error: "locked_deck" });
  });
  it("a body of another shape is not accepted as the answer", async () => {
    const t = setup([{ status: 200, body: completeResponse }]);
    expect(await t.sink.learnBonus(learnReq)).toEqual({ status: "queued" });
  });
});

describe("rewards (POST /api/rewards/check-in and /api/rewards/pieces through the queue)", () => {
  const checkInReq: CheckInRequest = { id: uuid(6161), checkedInAt: "2026-12-10T01:00:00.000Z" };
  const checkInRes: CheckInResponse = { localDate: "2026-12-10", created: true, rewards: { balance: 1, lifetime: 1, level: 1 } };
  const pieceReq: PieceRequest = { id: uuid(6262), picture: 1, piece: 4 };
  const pieceRes: PieceResponse = { status: "created", picture: 1, piece: 4, piecesOpen: [4], rewards: { balance: 0, lifetime: 4, level: 1 } };

  it("a check-in waits for earlier items, posts to API_REWARDS.checkIn and resolves done", async () => {
    const t = setup([okFor(1), { status: 200, body: checkInRes }]);
    t.sink.sendAttempt(attempt(1));
    expect(await t.sink.checkIn(checkInReq)).toEqual({ status: "done", response: checkInRes });
    expect(t.calls.map((c) => c.url)).toEqual([API.attempts, API_REWARDS.checkIn]);
    expect(t.calls[1].body).toEqual(checkInReq);
  });
  it("a piece posts to API_REWARDS.pieces and resolves done; a duplicate answer is done too", async () => {
    const t = setup([{ status: 200, body: pieceRes }, { status: 200, body: { ...pieceRes, status: "duplicate" } }]);
    expect(await t.sink.buyPiece(pieceReq)).toEqual({ status: "done", response: pieceRes });
    expect(await t.sink.buyPiece({ ...pieceReq, id: uuid(6263) })).toEqual({ status: "done", response: { ...pieceRes, status: "duplicate" } });
    expect(t.calls.map((c) => c.url)).toEqual([API_REWARDS.pieces, API_REWARDS.pieces]);
    expect(t.calls[0].body).toEqual(pieceReq);
  });
  it("the same request id is queued once (keyed url|id); offline it resolves queued and is sent later", async () => {
    const t = setup([new Error("offline"), { status: 200, body: checkInRes }, { status: 200, body: pieceRes }]);
    const p1 = t.sink.checkIn(checkInReq);
    expect(t.sink.checkIn(checkInReq)).toBe(p1);
    const q1 = t.sink.buyPiece(pieceReq);
    expect(t.sink.buyPiece(pieceReq)).toBe(q1);
    // a check-in and a piece with the same id are different items (the key starts with the url)
    void t.sink.buyPiece({ ...pieceReq, id: checkInReq.id });
    expect(await p1).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(3);
    // the screens name what waits: one check-in and two pieces
    expect(t.sink.getState()).toMatchObject({ pendingCheckIns: 1, pendingPieces: 2, pendingBonus: 0 });
    await t.runTimer();
    expect(t.calls.slice(1).map((c) => c.url)).toEqual([API_REWARDS.checkIn, API_REWARDS.pieces, API_REWARDS.pieces]);
  });
  it("a 409 settles rejected with the server's code", async () => {
    const t = setup([{ status: 409, body: { error: "insufficient_points" } }, { status: 409, body: { error: "id_conflict" } }]);
    expect(await t.sink.buyPiece(pieceReq)).toEqual({ status: "rejected", code: 409, error: "insufficient_points" });
    expect(await t.sink.checkIn(checkInReq)).toEqual({ status: "rejected", code: 409, error: "id_conflict" });
  });
  it("a body of another shape is not accepted as the answer (a check-in answer is not a piece answer, and back)", async () => {
    const t = setup([{ status: 200, body: pieceRes }]);
    expect(await t.sink.checkIn(checkInReq)).toEqual({ status: "queued" });
    const u = setup([{ status: 200, body: checkInRes }]);
    expect(await u.sink.buyPiece(pieceReq)).toEqual({ status: "queued" });
    const v = setup([{ status: 200, body: completeResponse }]);
    expect(await v.sink.buyPiece(pieceReq)).toEqual({ status: "queued" });
    // the answer of the old week pictures is not a piece answer any more
    const w = setup([{ status: 200, body: { status: "created", week: 1, piece: 4, pictureComplete: false, rewards: pieceRes.rewards } }]);
    expect(await w.sink.buyPiece(pieceReq)).toEqual({ status: "queued" });
  });
});

// The retest end screen gives a verdict only for answers the server stored (weakness drills, docs/PROGRESS.md 3.1).
describe("createHttpSink: onAttemptResult", () => {
  const listen = (t: ReturnType<typeof setup>) => {
    const got: unknown[] = [];
    const off = t.sink.onAttemptResult((r) => got.push(r));
    return { got, off };
  };

  it("delivers stored (with the server's score) or rejected (with the reason) per attempt that leaves the queue", async () => {
    const t = setup([{ status: 200, body: { results: [created(1), { id: uuid(2), status: "duplicate", correct: false, score: 0 }, { id: uuid(3), status: "rejected", reason: "not_in_session" }] } }]);
    const { got } = listen(t);
    [1, 2, 3].forEach((n) => t.sink.sendAttempt(attempt(n)));
    await settle();
    expect(got).toEqual([
      { id: uuid(1), status: "stored", score: 1 },
      { id: uuid(2), status: "stored", score: 0 },
      { id: uuid(3), status: "rejected", reason: "not_in_session" },
    ]);
  });

  it("a duplicate the server answers without a grade is stored with an unknown score; a dropped batch is rejected", async () => {
    const t = setup([{ status: 200, body: { results: [{ id: uuid(1), status: "duplicate" }] } }, { status: 400, body: { error: "invalid_body" } }]);
    const { got, off } = listen(t);
    t.sink.sendAttempt(attempt(1));
    await settle();
    t.sink.sendAttempt(attempt(2));
    await settle();
    expect(got).toEqual([{ id: uuid(1), status: "stored", score: null }, { id: uuid(2), status: "rejected", reason: "invalid" }]);
    off();
  });

  it("delivers nothing for an attempt that stays queued", async () => {
    const t = setup([{ status: 503, body: {} }]);
    const { got } = listen(t);
    t.sink.sendAttempt(attempt(1));
    await settle();
    expect(got).toEqual([]);
  });
});

describe("createHttpSink: a 200 whose body fails the response check", () => {
  const bad: Reply = { status: 200, body: { nope: true } };
  const badAttempts: Reply = { status: 200, body: { results: [] } };
  const MIN = 60_000;

  it("attempts are never dropped for it: they survive many such answers and are saved when a good one comes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup(Array.from({ length: 10 }, () => badAttempts), () => okFor(1, 2));
    const got: unknown[] = [];
    t.sink.onAttemptResult((r) => got.push(r));
    [1, 2].forEach((n) => t.sink.sendAttempt(attempt(n)));
    await settle();
    for (let i = 0; i < 9; i++) {
      t.clock.ms += 10 * MIN;
      await t.runTimer();
      expect(t.sink.pendingCount()).toBe(2);
    }
    expect(got).toEqual([]);
    await t.runTimer();
    expect(t.calls).toHaveLength(11);
    expect(t.sink.pendingCount()).toBe(0);
    expect(got).toEqual([1, 2].map((n) => ({ id: uuid(n), status: "stored", score: 1 })));
  });

  it("reviews are never dropped for it either", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = { id: uuid(1), sessionId: uuid(8888), vocabId: "v-hello", direction: "en_th" as const, rating: 3 as const, reviewedAt: "2026-11-26T10:00:00.000Z" };
    const t = setup(Array.from({ length: 6 }, () => badAttempts), () => ({ status: 200, body: { results: [{ id: uuid(1), status: "duplicate", card: {} }] } }));
    const got: unknown[] = [];
    t.sink.onReviewResult((x) => got.push(x));
    t.sink.sendReview(r);
    await settle();
    for (let i = 0; i < 5; i++) {
      t.clock.ms += 10 * MIN;
      await t.runTimer();
    }
    expect(t.sink.pendingCount()).toBe(1);
    expect(got).toEqual([]);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("a completion is kept after 3 bad answers in quick succession (a server restart lasts longer than a few seconds)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([bad, bad, bad, bad], () => ({ status: 200, body: completeResponse }));
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "queued" });
    for (let i = 0; i < 3; i++) {
      t.clock.ms += 1000 * 2 ** i;
      await t.runTimer();
    }
    expect(t.calls).toHaveLength(4);
    expect(t.sink.pendingCount()).toBe(1);
    expect(t.live()).toHaveLength(1);
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(0);
  });

  it("a completion gives up (leaves the queue, the backoff stops) after 3 consecutive bad answers spanning at least 2 minutes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([], () => bad);
    expect(await t.sink.completePractice(practiceReq)).toEqual({ status: "queued" });
    t.clock.ms = 1 * MIN;
    await t.runTimer();
    t.clock.ms = 2 * MIN - 1;
    await t.runTimer();
    expect(t.sink.pendingCount()).toBe(1); // 3 answers but not 2 minutes yet
    t.clock.ms = 2 * MIN;
    await t.runTimer();
    expect(t.calls).toHaveLength(4);
    expect(t.sink.pendingCount()).toBe(0);
    expect(t.live()).toHaveLength(0);
  });

  it("any other answer for the completion (5xx, network error) starts the count again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([bad, bad, { status: 503 }, bad, bad, new TypeError("Failed to fetch"), bad, bad], () => bad);
    await t.sink.completeLesson(completion);
    for (let i = 0; i < 7; i++) {
      t.clock.ms += 5 * MIN;
      await t.runTimer();
      expect(t.sink.pendingCount()).toBe(1);
    }
    t.clock.ms += 5 * MIN;
    await t.runTimer(); // the third bad answer in a row, long after the first of the run
    expect(t.calls).toHaveLength(9);
    expect(t.sink.pendingCount()).toBe(0);
  });

  const giveUp = async (t: ReturnType<typeof setup>) => {
    await t.sink.completeLesson(completion);
    for (let i = 0; i < 2; i++) {
      t.clock.ms += 2 * MIN;
      await t.runTimer();
    }
    expect(t.sink.pendingCount()).toBe(0);
  };

  it("asked again after giving up (the end screen does this once the queue is empty): sent once, rejected 400 at once if still bad", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([], () => bad);
    await giveUp(t);
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "rejected", code: 400 });
    expect(t.calls).toHaveLength(4);
    expect(t.live()).toHaveLength(0);
  });

  it("asked again after giving up and the server now answers well: done, and the memory of the give-up is cleared", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([bad, bad, bad, { status: 200, body: completeResponse }], () => bad);
    await giveUp(t);
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "done", response: completeResponse });
    // a later bad answer for the same completion starts a fresh run instead of failing at once
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(1);
  });

  it("a different completion clears the memory of the give-up", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup([bad, bad, bad, { status: 200, body: practiceResponse }], () => bad);
    await giveUp(t);
    expect(await t.sink.completePractice(practiceReq)).toMatchObject({ status: "done" });
    expect(await t.sink.completeLesson(completion)).toEqual({ status: "queued" });
    expect(t.sink.pendingCount()).toBe(1);
  });
});
