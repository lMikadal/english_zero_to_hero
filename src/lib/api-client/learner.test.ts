// @vitest-environment node
// Who the page belongs to, as the browser knows it (docs/plans/login-plan.md F.2). Not authentication: identity on the
// server comes only from getCurrentUserId(); this value only labels queued items and the learner-claim header.
import { afterEach, describe, expect, it, vi } from "vitest";
import { LOCAL_USER_ID } from "@/lib/server/current-user";
import {
  LEARNER_CLAIM_HEADER, LOCAL_LEARNER, bindPageLearner, isQueueLearner, onPageLearnerChange, pageLearner, recordOwner, resetPageLearnerForTests,
} from "./learner";

afterEach(() => {
  resetPageLearnerForTests();
  vi.unstubAllGlobals();
});

describe("LOCAL_LEARNER", () => {
  it("is the server's single learner until login exists (the same id as current-user.ts)", () => {
    expect(LOCAL_LEARNER.id).toBe(LOCAL_USER_ID);
    expect(LOCAL_LEARNER.name.length).toBeGreaterThan(0);
  });

  it("the claim header is lower case and not x-ezh-* (peer-stamp.ts deletes every x-ezh-* a client sends)", () => {
    expect(LEARNER_CLAIM_HEADER).toBe("learner-claim");
    expect(LEARNER_CLAIM_HEADER.startsWith("x-ezh-")).toBe(false);
  });
});

describe("isQueueLearner", () => {
  it("accepts { id, name } with a non-empty id and a string name only", () => {
    expect(isQueueLearner({ id: "local", name: "x" })).toBe(true);
    expect(isQueueLearner({ id: "b2c1", name: "" })).toBe(true);
    for (const v of [null, undefined, 5, "local", {}, { id: "", name: "x" }, { id: 5, name: "x" }, { id: "a" }, { id: "a", name: 3 }]) {
      expect(isQueueLearner(v), JSON.stringify(v)).toBe(false);
    }
  });
});

describe("recordOwner: whose a stored queue record is", () => {
  it("a record with a learner belongs to that learner", () => {
    expect(recordOwner({ id: "attempt|1", learner: { id: "b2c1", name: "บี" } })).toEqual({ id: "b2c1", name: "บี" });
  });

  it("a record written before learners were recorded (no `learner` at all) is the local learner's (plan F.2)", () => {
    expect(recordOwner({ id: "attempt|1", at: 1, seq: 0, entry: {} })).toEqual(LOCAL_LEARNER);
    expect(recordOwner(42)).toEqual(LOCAL_LEARNER); // not even a record: whatever an old build left is the old single learner's
  });

  it("the owner is decided by learner.id alone; a missing or non-string name is \"\"", () => {
    expect(recordOwner({ id: "attempt|1", learner: { id: "b2" } })).toEqual({ id: "b2", name: "" });
    expect(recordOwner({ id: "attempt|1", learner: { id: "b2", name: 5 } })).toEqual({ id: "b2", name: "" });
  });

  it("a record whose learner id is unreadable belongs to nobody (never sent or deleted; counted as unreadable)", () => {
    expect(recordOwner({ id: "attempt|1", learner: null })).toBeNull();
    expect(recordOwner({ id: "attempt|1", learner: { id: 7 } })).toBeNull();
    expect(recordOwner({ id: "attempt|1", learner: { id: "" } })).toBeNull();
    expect(recordOwner({ id: "attempt|1", learner: "local" })).toBeNull();
  });
});

describe("the page's learner", () => {
  it("is the local learner until the root layout binds one (only learner before login)", () => {
    vi.stubGlobal("window", {});
    expect(pageLearner()).toEqual(LOCAL_LEARNER);
  });

  it("is what the root layout bound, including null (nobody signed in)", () => {
    vi.stubGlobal("window", {});
    bindPageLearner({ id: "b2c1", name: "บี" });
    expect(pageLearner()).toEqual({ id: "b2c1", name: "บี" });
    bindPageLearner(null);
    expect(pageLearner()).toBeNull();
  });

  it("binding on the server does nothing (one module value would be shared by every request)", () => {
    bindPageLearner({ id: "b2c1", name: "บี" });
    expect(pageLearner()).toEqual(LOCAL_LEARNER);
  });

  it("tells listeners when a DIFFERENT learner is bound, not when the same one is bound again", () => {
    vi.stubGlobal("window", {});
    const seen: unknown[] = [];
    const off = onPageLearnerChange((l) => seen.push(l));
    bindPageLearner(LOCAL_LEARNER);
    bindPageLearner({ ...LOCAL_LEARNER });
    bindPageLearner({ id: "b2c1", name: "บี" });
    off();
    bindPageLearner(null);
    expect(seen).toEqual([{ id: "b2c1", name: "บี" }]);
  });
});
