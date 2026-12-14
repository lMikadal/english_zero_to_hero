// conversationAvailable: whether the "คุยต่อกับ AI" step should exist (PR 8 reads it in a server component).
import { describe, expect, it } from "vitest";
import { conversationAvailable } from "./available";

// a stand-in, deliberately not shaped like a real key (src/lib/ai/secret-scan.test.ts)
const ON = { ANTHROPIC_API_KEY: "test-key-not-real", AI_CONVERSATION_ENABLED: "true", AI_CONVERSATION_MODEL: "claude-haiku-5-5" };

describe("conversationAvailable", () => {
  it("true with a key, the flag on and a known model", () => {
    expect(conversationAvailable(ON)).toBe(true);
  });
  it.each([
    ["no key", { ...ON, ANTHROPIC_API_KEY: "" }],
    ["the flag off", { ...ON, AI_CONVERSATION_ENABLED: "false" }],
    ["no flag", { ...ON, AI_CONVERSATION_ENABLED: undefined }],
    ["no model", { ...ON, AI_CONVERSATION_MODEL: "" }],
    ["an unknown model", { ...ON, AI_CONVERSATION_MODEL: "claude-3-haiku" }],
    ["a malformed cap", { ...ON, AI_MONTHLY_CAP_USD: "lots" }],
    ["the fake client in production", { ...ON, AI_CLIENT: "fake", NODE_ENV: "production" }],
    ["an empty environment", {}],
  ])("false with %s", (_n, env) => {
    expect(conversationAvailable(env)).toBe(false);
  });
  it("only the conversation switch matters (writing may be off), and the writing switch alone is not enough", () => {
    expect(conversationAvailable({ ...ON, AI_WRITING_ENABLED: "false" })).toBe(true);
    expect(conversationAvailable({ ANTHROPIC_API_KEY: "test-key-not-real", AI_WRITING_ENABLED: "true", AI_WRITING_MODEL: "claude-haiku-5-5" })).toBe(false);
  });
});
