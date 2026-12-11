// The AI settings read from the environment (docs/plans/ai-plan.md). A pure function of an env object: no process.env here.
import { describe, expect, it } from "vitest";
import { AI_MODELS, aiApiKey, readAiConfig } from "./config";

// a stand-in, deliberately not shaped like a real key (src/lib/ai/secret-scan.test.ts)
const KEY = "test-key-not-real";
const ALL_ON = {
  ANTHROPIC_API_KEY: KEY,
  AI_WRITING_ENABLED: "true",
  AI_CONVERSATION_ENABLED: "true",
  AI_WRITING_MODEL: "claude-haiku-5-5",
  AI_CONVERSATION_MODEL: "claude-sonnet-5-5",
};

describe("readAiConfig", () => {
  it("knows exactly the three model ids, with no default", () => {
    expect(AI_MODELS).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"]);
  });

  it("an empty environment: everything off for lack of a key, no app cap, the real client", () => {
    const c = readAiConfig({});
    expect(c.hasKey).toBe(false);
    expect(c.writing).toEqual({ on: false, reason: "no_key" });
    expect(c.conversation).toEqual({ on: false, reason: "no_key" });
    expect(c.monthlyCapUsd).toBeNull();
    expect(c.client).toBe("real");
    expect(c.problems).toEqual([]);
  });

  it("empty strings (as in the .env examples) are the same as unset", () => {
    const c = readAiConfig({ ANTHROPIC_API_KEY: "", AI_WRITING_ENABLED: "", AI_WRITING_MODEL: "", AI_MONTHLY_CAP_USD: "", AI_CLIENT: "" });
    expect(c.writing).toEqual({ on: false, reason: "no_key" });
    expect(c.monthlyCapUsd).toBeNull();
    expect(c.problems).toEqual([]);
  });

  it("key + flag + known model = on, with that model, for each feature separately", () => {
    const c = readAiConfig(ALL_ON);
    expect(c.hasKey).toBe(true);
    expect(c.writing).toEqual({ on: true, model: "claude-haiku-5-5" });
    expect(c.conversation).toEqual({ on: true, model: "claude-sonnet-5-5" });
  });

  it.each([
    ["no key", { ...ALL_ON, ANTHROPIC_API_KEY: undefined }, "no_key"],
    ["a key of only spaces", { ...ALL_ON, ANTHROPIC_API_KEY: "   " }, "no_key"],
    ["no key outranks every other reason", { AI_WRITING_ENABLED: "yes", AI_WRITING_MODEL: "gpt" }, "no_key"],
    ["flag unset", { ...ALL_ON, AI_WRITING_ENABLED: undefined }, "disabled"],
    ["flag false", { ...ALL_ON, AI_WRITING_ENABLED: "false" }, "disabled"],
    ["flag malformed (yes)", { ...ALL_ON, AI_WRITING_ENABLED: "yes" }, "disabled"],
    ["flag malformed (1)", { ...ALL_ON, AI_WRITING_ENABLED: "1" }, "disabled"],
    ["model unset", { ...ALL_ON, AI_WRITING_MODEL: undefined }, "no_model"],
    ["model empty", { ...ALL_ON, AI_WRITING_MODEL: " " }, "no_model"],
    ["an unknown model id", { ...ALL_ON, AI_WRITING_MODEL: "claude-3-haiku" }, "unknown_model"],
    ["a model id in the wrong case", { ...ALL_ON, AI_WRITING_MODEL: "Claude-Haiku-5-5" }, "unknown_model"],
    ["a malformed monthly cap", { ...ALL_ON, AI_MONTHLY_CAP_USD: "5$" }, "invalid_setting"],
    ["a zero monthly cap", { ...ALL_ON, AI_MONTHLY_CAP_USD: "0" }, "invalid_setting"],
    ["a negative monthly cap", { ...ALL_ON, AI_MONTHLY_CAP_USD: "-2" }, "invalid_setting"],
    ["an unknown AI_CLIENT", { ...ALL_ON, AI_CLIENT: "mock" }, "invalid_setting"],
    ["AI_CLIENT=fake in production", { ...ALL_ON, AI_CLIENT: "fake", NODE_ENV: "production" }, "invalid_setting"],
  ])("writing is off with a reason: %s", (_name, env, reason) => {
    const c = readAiConfig(env);
    expect(c.writing).toEqual({ on: false, reason });
  });

  it("one feature off does not turn the other off", () => {
    const c = readAiConfig({ ...ALL_ON, AI_WRITING_MODEL: "nope" });
    expect(c.writing).toEqual({ on: false, reason: "unknown_model" });
    expect(c.conversation).toEqual({ on: true, model: "claude-sonnet-5-5" });
  });

  it("a malformed shared setting (cap, client) turns both features off: never spend on a setting that was misread", () => {
    const c = readAiConfig({ ...ALL_ON, AI_MONTHLY_CAP_USD: "two" });
    expect(c.writing).toEqual({ on: false, reason: "invalid_setting" });
    expect(c.conversation).toEqual({ on: false, reason: "invalid_setting" });
    expect(c.monthlyCapUsd).toBeNull();
  });

  it("reads a positive monthly cap; unset means no cap of the app's own (the API account's limit applies)", () => {
    expect(readAiConfig({ ...ALL_ON, AI_MONTHLY_CAP_USD: "2" }).monthlyCapUsd).toBe(2);
    expect(readAiConfig({ ...ALL_ON, AI_MONTHLY_CAP_USD: "0.50" }).monthlyCapUsd).toBe(0.5);
    expect(readAiConfig({ ...ALL_ON, AI_MONTHLY_CAP_USD: " 3 " }).monthlyCapUsd).toBe(3);
    expect(readAiConfig(ALL_ON).monthlyCapUsd).toBeNull();
    expect(readAiConfig({ ...ALL_ON, AI_MONTHLY_CAP_USD: "2" }).writing.on).toBe(true);
  });

  it.each(["1e3", "Infinity", "NaN", "0x10", "2,5", ".5"])("refuses the cap %s (the same rule as scripts/prod/check-env.sh)", (cap) => {
    expect(readAiConfig({ ...ALL_ON, AI_MONTHLY_CAP_USD: cap }).writing).toEqual({ on: false, reason: "invalid_setting" });
  });

  it("the fake client is allowed outside production only", () => {
    expect(readAiConfig({ ...ALL_ON, AI_CLIENT: "fake", NODE_ENV: "test" }).client).toBe("fake");
    expect(readAiConfig({ ...ALL_ON, AI_CLIENT: "fake" }).client).toBe("fake");
    expect(readAiConfig({ ...ALL_ON, AI_CLIENT: "real", NODE_ENV: "production" }).client).toBe("real");
    const prod = readAiConfig({ ...ALL_ON, AI_CLIENT: "fake", NODE_ENV: "production" });
    expect(prod.client).toBe("real");
    expect(prod.writing.on).toBe(false);
  });

  it("names each malformed value in problems, and never the key", () => {
    const c = readAiConfig({ ...ALL_ON, AI_WRITING_ENABLED: "yes", AI_CONVERSATION_MODEL: "claude-9", AI_MONTHLY_CAP_USD: "x", AI_CLIENT: "mock" });
    const all = c.problems.join("\n");
    for (const name of ["AI_WRITING_ENABLED", "AI_CONVERSATION_MODEL", "AI_MONTHLY_CAP_USD", "AI_CLIENT"]) expect(all).toContain(name);
    expect(all).not.toContain(KEY);
    expect(JSON.stringify(c)).not.toContain(KEY);
  });

  it("never throws, whatever the values", () => {
    const junk = { ANTHROPIC_API_KEY: "\u0000", AI_WRITING_ENABLED: "\n", AI_WRITING_MODEL: "x".repeat(10_000), AI_MONTHLY_CAP_USD: "1".repeat(400), AI_CLIENT: "🙂" };
    expect(() => readAiConfig(junk)).not.toThrow();
  });
});

describe("aiApiKey (for the future client module only)", () => {
  it("returns the trimmed key, or undefined when there is none", () => {
    expect(aiApiKey({ ANTHROPIC_API_KEY: ` ${KEY} ` })).toBe(KEY);
    expect(aiApiKey({ ANTHROPIC_API_KEY: "" })).toBeUndefined();
    expect(aiApiKey({})).toBeUndefined();
  });
});
