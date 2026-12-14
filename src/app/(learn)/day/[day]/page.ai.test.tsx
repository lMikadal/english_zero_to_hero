// The "ให้ AI ตรวจ" flag (docs/plans/ai-plan.md D5, 3.2, PR 6) is computed here on the server and handed to the client
// player as a plain boolean: the client never asks for it and never sees the key or the model.
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DayPage from "./page";

vi.mock("../../access", () => ({
  getGate: async () => ({ currentDay: 365, blocking: null, playableDay: 365 }),
  getDayStatus: async () => "not_started",
}));
vi.mock("@/components/player/DayPlayer", () => ({
  DayPlayer: (p: Record<string, unknown>) => <p data-testid="player">{`day ${(p.lesson as { day: number }).day} ai ${JSON.stringify(p.aiWriting)} chat ${JSON.stringify(p.aiConversation)}`}</p>,
}));

const AI_ENV = ["ANTHROPIC_API_KEY", "AI_WRITING_ENABLED", "AI_CONVERSATION_ENABLED", "AI_WRITING_MODEL", "AI_CONVERSATION_MODEL", "AI_MONTHLY_CAP_USD", "AI_CLIENT"];
const show = async () => render(await DayPage({ params: Promise.resolve({ day: "7" }), searchParams: Promise.resolve({}) }));

describe("day page: the AI writing flag", () => {
  beforeEach(() => { for (const name of AI_ENV) vi.stubEnv(name, ""); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("is false when the feature is not set up", async () => {
    await show();
    expect(screen.getByTestId("player")).toHaveTextContent("day 7 ai false chat false");
  });

  it("is true with a key, the switch on and a known model (writingFeedbackAvailable)", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    vi.stubEnv("AI_WRITING_ENABLED", "true");
    vi.stubEnv("AI_WRITING_MODEL", "claude-haiku-5-5");
    await show();
    expect(screen.getByTestId("player")).toHaveTextContent("day 7 ai true chat false");
  });

  it("stays false with the switch on but no model", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    vi.stubEnv("AI_WRITING_ENABLED", "true");
    await show();
    expect(screen.getByTestId("player")).toHaveTextContent("day 7 ai false chat false");
  });

  it("hands the conversation flag the same way (conversationAvailable, PR 8): true only when that feature is set up", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    vi.stubEnv("AI_CONVERSATION_ENABLED", "true");
    vi.stubEnv("AI_CONVERSATION_MODEL", "claude-haiku-5-5");
    await show();
    expect(screen.getByTestId("player")).toHaveTextContent("day 7 ai false chat true");
  });

  it("the conversation stays off with its switch on but no model", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    vi.stubEnv("AI_CONVERSATION_ENABLED", "true");
    await show();
    expect(screen.getByTestId("player")).toHaveTextContent("day 7 ai false chat false");
  });
});
