// @vitest-environment node
// The ONE way the browser calls the app's API (docs/plans/login-plan.md F.2): it adds the learner-claim header, so the server
// can refuse a request recorded for a different learner. fetch-guard.test.ts fails when a client fetch goes around it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "./api-fetch";
import { LEARNER_CLAIM_HEADER, bindPageLearner, resetPageLearnerForTests } from "./learner";

const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("window", {});
});
afterEach(() => {
  resetPageLearnerForTests();
  vi.unstubAllGlobals();
});

const sentHeaders = () => (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>;

describe("apiFetch", () => {
  it("adds the page learner's claim to an /api/ request and keeps everything else as given", async () => {
    const signal = new AbortController().signal;
    await apiFetch("/api/settings/accent", { method: "POST", headers: { "content-type": "application/json" }, body: "{}", signal });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/settings/accent");
    expect(init).toMatchObject({ method: "POST", body: "{}", signal });
    expect(sentHeaders()).toEqual({ "content-type": "application/json", [LEARNER_CLAIM_HEADER]: "local" });
  });

  it("claims the learner the root layout bound", async () => {
    bindPageLearner({ id: "b2c1", name: "บี" });
    await apiFetch("/api/attempts", { method: "POST", headers: {}, body: "{}" });
    expect(sentHeaders()[LEARNER_CLAIM_HEADER]).toBe("b2c1");
  });

  it("keeps a claim the caller already set (the offline queue claims the learner each item was recorded for)", async () => {
    await apiFetch("/api/attempts", { method: "POST", headers: { [LEARNER_CLAIM_HEADER]: "a1" }, body: "{}" });
    expect(sentHeaders()[LEARNER_CLAIM_HEADER]).toBe("a1");
  });

  it("sends no claim when nobody is signed in on this page (bound null)", async () => {
    bindPageLearner(null);
    await apiFetch("/api/attempts", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(sentHeaders()).toEqual({ "content-type": "application/json" });
  });

  it("never puts the learner in the URL, and never sends a claim anywhere but this app's /api/", async () => {
    await apiFetch("/api/attempts", { method: "POST", headers: {}, body: "{}" });
    expect(String(fetchMock.mock.calls[0][0 as never])).not.toContain("local");
    fetchMock.mockClear();
    for (const url of ["https://evil.example/api/x", "//evil.example/api/x", "/apix", "/day/1"]) {
      await apiFetch(url, { method: "POST", headers: {}, body: "{}" });
      expect(sentHeaders(), url).toEqual({});
      fetchMock.mockClear();
    }
  });
});
