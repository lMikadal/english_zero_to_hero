// @vitest-environment node
// The AI routes' default fetch goes through apiFetch, so it carries the learner-claim header (docs/plans/login-plan.md F.2).
import { afterEach, describe, expect, it, vi } from "vitest";
import { postGuess } from "@/components/rewards/guess-request";
import { browserFetch } from "./route-client";

afterEach(() => vi.unstubAllGlobals());

describe("the browser fetch of the AI routes and the rewards guess", () => {
  it("adds learner-claim to the request it is given", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", {});
    await browserFetch("/api/ai/conversation", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    await postGuess()({ id: "00000000-0000-4000-8000-000000000001", picture: 1, guess: "cat" } as never);
    for (const call of fetchMock.mock.calls as unknown as [string, RequestInit][]) {
      expect(call[1].headers).toMatchObject({ "content-type": "application/json", "learner-claim": "local" });
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
