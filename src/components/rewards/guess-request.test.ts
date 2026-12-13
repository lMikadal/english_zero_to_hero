import { describe, expect, it, vi } from "vitest";
import { API_REWARDS } from "@/lib/rewards/contract";
import { postGuess } from "./guess-request";

const req = { id: "11111111-1111-4111-8111-111111111111", picture: 1, guess: "cat" };
const reply = (status: number, body: unknown) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

describe("postGuess (POST /api/rewards/guess, never through the offline queue)", () => {
  it("posts the request as JSON, unchanged", async () => {
    const fetch = vi.fn(async () => reply(200, { correct: false }));
    await postGuess(fetch)(req);
    expect(fetch).toHaveBeenCalledWith(API_REWARDS.guess, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req) });
  });

  it("a wrong and a right answer are ok", async () => {
    expect(await postGuess(async () => reply(200, { correct: false }))(req)).toEqual({ status: "ok", body: { correct: false } });
    const right = { correct: true, picture: 1, word: "cat", meaningTh: "แมว", nextPicture: 2, rewards: { balance: 1, lifetime: 5, level: 1 } };
    expect(await postGuess(async () => reply(200, right))(req)).toEqual({ status: "ok", body: right });
  });

  it("a 409 or 400 is refused with the server's code", async () => {
    expect(await postGuess(async () => reply(409, { error: "not_current_picture" }))(req)).toEqual({ status: "refused", error: "not_current_picture" });
    expect(await postGuess(async () => reply(400, {}))(req)).toEqual({ status: "refused", error: "invalid_body" });
  });

  it("no connection, a 5xx or a body of another shape is a network failure (safe to send again with the same id)", async () => {
    expect(await postGuess(async () => Promise.reject(new TypeError("Failed to fetch")))(req)).toEqual({ status: "network" });
    expect(await postGuess(async () => reply(503, {}))(req)).toEqual({ status: "network" });
    expect(await postGuess(async () => reply(200, { correct: "yes" }))(req)).toEqual({ status: "network" });
    expect(await postGuess(async () => reply(200, { correct: true }))(req)).toEqual({ status: "network" });
  });
});
