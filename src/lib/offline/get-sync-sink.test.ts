// The shared queue belongs to the page's learner (docs/plans/login-plan.md F.2): the root layout binds it (OfflineQueue)
// before anything on the page asks for the sink. Login and logout are full page loads, so the learner never changes under a
// living page; if it ever did, the old learner's sink is not reused for the new one.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AttemptInput } from "@/lib/attempts/contract";
import { LEARNER_CLAIM_HEADER, bindPageLearner, resetPageLearnerForTests } from "@/lib/api-client/learner";
import { getSyncSink } from "./http-sink";

const attempt: AttemptInput = {
  id: "00000000-0000-4000-8000-000000000001", exerciseId: "d001-read-01", sessionId: "00000000-0000-4000-8000-000000009999",
  source: "lesson", attemptNo: 1, answer: { kind: "choices", selected: [0] }, createdAt: "2026-11-25T10:00:00.000Z",
};
const fetchMock = vi.fn(async () => new Response(JSON.stringify({ results: [{ id: attempt.id, status: "created" }] }), { status: 200 }));
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise<void>((r) => setTimeout(r, 0));
};
const claims = () => fetchMock.mock.calls.map((c) => ((c as unknown as [string, RequestInit])[1].headers as Record<string, string>)[LEARNER_CLAIM_HEADER]);

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  getSyncSink().dispose();
  resetPageLearnerForTests();
  vi.unstubAllGlobals();
});

describe("getSyncSink and the page's learner", () => {
  it("before any binding the shared sink is the local learner's (the only learner before login)", async () => {
    getSyncSink().sendAttempt(attempt);
    await settle();
    expect(claims()).toEqual(["local"]);
  });

  it("is created for the learner the root layout bound, and claims that learner", async () => {
    bindPageLearner({ id: "b2", name: "บี" });
    getSyncSink().sendAttempt(attempt);
    await settle();
    expect(claims()).toEqual(["b2"]);
  });

  it("binding a different learner retires the shared sink: the next call gets a new one for the new learner", async () => {
    const first = getSyncSink();
    bindPageLearner({ id: "b2", name: "บี" });
    const second = getSyncSink();
    expect(second).not.toBe(first);
    bindPageLearner({ id: "b2", name: "บี" }); // the same learner again: kept
    expect(getSyncSink()).toBe(second);
  });
});
