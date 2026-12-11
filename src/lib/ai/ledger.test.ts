// The value sets stored in ai_calls must match the app's own (schema.ts takes no runtime import from lib/, so it keeps a copy).
import { describe, expect, expectTypeOf, it } from "vitest";
import { AI_CALL_OUTCOMES, AI_FEATURES, type AiCallOutcome } from "@/db/schema";
import { AI_ERROR_CODES, type AiErrorCode } from "./port";

describe("ai_calls value sets", () => {
  it("outcome = ok or one of the port's error codes (ai_cap_reached included), nothing else", () => {
    expect([...AI_CALL_OUTCOMES].sort()).toEqual(["ok", ...AI_ERROR_CODES].sort());
    expectTypeOf<AiCallOutcome>().toEqualTypeOf<"ok" | AiErrorCode>();
    expect(AI_ERROR_CODES).toContain("ai_cap_reached");
  });
  it("feature = writing | conversation | eval", () => {
    expect(AI_FEATURES).toEqual(["writing", "conversation", "eval"]);
  });
});
