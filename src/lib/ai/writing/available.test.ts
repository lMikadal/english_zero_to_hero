// writingFeedbackAvailable: whether the "ให้ AI ตรวจ" button should exist (PR 6 reads it in a server component).
import { describe, expect, it } from "vitest";
import { writingFeedbackAvailable } from "./available";

// a stand-in, deliberately not shaped like a real key (src/lib/ai/secret-scan.test.ts)
const ON = { ANTHROPIC_API_KEY: "test-key-not-real", AI_WRITING_ENABLED: "true", AI_WRITING_MODEL: "claude-haiku-5-5" };

describe("writingFeedbackAvailable", () => {
  it("true with a key, the flag on and a known model", () => {
    expect(writingFeedbackAvailable(ON)).toBe(true);
  });
  it.each([
    ["no key", { ...ON, ANTHROPIC_API_KEY: "" }],
    ["the flag off", { ...ON, AI_WRITING_ENABLED: "false" }],
    ["no flag", { ...ON, AI_WRITING_ENABLED: undefined }],
    ["no model", { ...ON, AI_WRITING_MODEL: "" }],
    ["an unknown model", { ...ON, AI_WRITING_MODEL: "claude-3-haiku" }],
    ["a malformed cap", { ...ON, AI_MONTHLY_CAP_USD: "lots" }],
    ["the fake client in production", { ...ON, AI_CLIENT: "fake", NODE_ENV: "production" }],
    ["an empty environment", {}],
  ])("false with %s", (_n, env) => {
    expect(writingFeedbackAvailable(env)).toBe(false);
  });
  it("only the writing switch matters (conversation may be off)", () => {
    expect(writingFeedbackAvailable({ ...ON, AI_CONVERSATION_ENABLED: "false" })).toBe(true);
  });
});
