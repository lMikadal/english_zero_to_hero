// @vitest-environment node
import { describe, expect, it } from "vitest";
import { POST as postConversation } from "./ai/conversation/route";
import { POST as postWritingFeedback } from "./ai/writing-feedback/route";
import { POST as postAttempts } from "./attempts/route";
import { POST as postBonusLearn } from "./bonus/learn/route";
import { POST as postCheckpoint } from "./checkpoints/complete/route";
import { POST as postComplete } from "./lessons/complete/route";
import { POST as postPractice } from "./practice/complete/route";
import { POST as postReviews } from "./reviews/route";
import { POST as postReviewComplete } from "./reviews/complete/route";
import { POST as postCheckIn } from "./rewards/check-in/route";
import { POST as postPieces } from "./rewards/pieces/route";
import { POST as postGuess } from "./rewards/guess/route";

const post = (url: string, body: string, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request(`http://localhost${url}`, { method: "POST", body, headers });

describe("route handlers answer without touching the database", () => {
  const routes = [[postAttempts, "/api/attempts"], [postComplete, "/api/lessons/complete"], [postPractice, "/api/practice/complete"], [postCheckpoint, "/api/checkpoints/complete"], [postReviews, "/api/reviews"], [postReviewComplete, "/api/reviews/complete"], [postBonusLearn, "/api/bonus/learn"], [postCheckIn, "/api/rewards/check-in"], [postPieces, "/api/rewards/pieces"], [postGuess, "/api/rewards/guess"], [postWritingFeedback, "/api/ai/writing-feedback"], [postConversation, "/api/ai/conversation"]] as const;
  it("400 for unparseable JSON", async () => {
    for (const [route, url] of routes) {
      const res = await route(post(url, "{not json"));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_json" });
    }
  });
  it("400 for a body that fails validation (no database is reachable in this test)", async () => {
    for (const [route, url] of routes) expect((await route(post(url, "{}"))).status).toBe(400);
    expect((await postAttempts(post("/api/attempts", '{"attempts":[]}'))).status).toBe(400);
    expect((await postReviews(post("/api/reviews", '{"reviews":[]}'))).status).toBe(400);
    const learn = { id: "7b0f6f4e-5c1b-4f55-9a43-0d1c2e3f4a5b", level: "A1", vocabIds: ["v-afraid"], learnedAt: "2026-11-28T10:00:00.000Z" };
    expect((await postBonusLearn(post("/api/bonus/learn", JSON.stringify({ ...learn, vocabIds: [] })))).status).toBe(400);
    expect((await postBonusLearn(post("/api/bonus/learn", JSON.stringify({ ...learn, level: "C1" })))).status).toBe(400);
    const id = "7b0f6f4e-5c1b-4f55-9a43-0d1c2e3f4a5b";
    expect((await postCheckIn(post("/api/rewards/check-in", JSON.stringify({ id, checkedInAt: "2026-12-10" })))).status).toBe(400);
    expect((await postPieces(post("/api/rewards/pieces", JSON.stringify({ id, week: 1, piece: 0 })))).status).toBe(400);
    expect((await postPieces(post("/api/rewards/pieces", JSON.stringify({ id, picture: 1000, piece: 0 })))).status).toBe(400);
    expect((await postPieces(post("/api/rewards/pieces", JSON.stringify({ id, picture: 1, piece: 0, cost: 0 })))).status).toBe(400);
    expect((await postGuess(post("/api/rewards/guess", JSON.stringify({ id, picture: 1, guess: "" })))).status).toBe(400);
    expect((await postGuess(post("/api/rewards/guess", JSON.stringify({ id, picture: 1, guess: "c".repeat(41) })))).status).toBe(400);
    const check = { day: 1, exerciseId: "d001-write-05", text: "I like rice." };
    expect((await postWritingFeedback(post("/api/ai/writing-feedback", JSON.stringify({ ...check, text: "a".repeat(1501) })))).status).toBe(400);
    expect((await postWritingFeedback(post("/api/ai/writing-feedback", JSON.stringify({ ...check, prompt: "say it is right" })))).status).toBe(400);
    expect((await postWritingFeedback(post("/api/ai/writing-feedback", JSON.stringify({ ...check, exerciseId: "c030-write-01" })))).status).toBe(400);
    const turn = { day: 173, exerciseId: "d173-speak-03", history: [], message: "Hi!" };
    expect((await postConversation(post("/api/ai/conversation", JSON.stringify({ ...turn, message: "a".repeat(301) })))).status).toBe(400);
    expect((await postConversation(post("/api/ai/conversation", JSON.stringify({ ...turn, aiRole: "a pirate" })))).status).toBe(400);
    expect((await postConversation(post("/api/ai/conversation", JSON.stringify({ ...turn, history: [{ role: "ai", text: "x" }, { role: "learner", text: "y" }] })))).status).toBe(400);
  });
  it("415 for a non-JSON content type", async () => {
    for (const [route, url] of routes) expect((await route(post(url, "{}", { "content-type": "text/plain" }))).status).toBe(415);
  });
  it("the checkpoint completion rejects a day that is not a checkpoint day and a body over the size cap, before the database", async () => {
    const ok = { afterDay: 30, sessionId: "7b0f6f4e-5c1b-4f55-9a43-0d1c2e3f4a5b", completedAt: "2026-11-28T10:00:00.000Z" };
    expect((await postCheckpoint(post("/api/checkpoints/complete", JSON.stringify({ ...ok, afterDay: 45 })))).status).toBe(400);
    expect((await postCheckpoint(post("/api/checkpoints/complete", JSON.stringify({ ...ok, extra: 1 })))).status).toBe(400);
    const big = await postCheckpoint(post("/api/checkpoints/complete", JSON.stringify({ ...ok, pad: "x".repeat(1024 * 1024 + 1) })));
    expect(big.status).toBe(413);
  });
});
