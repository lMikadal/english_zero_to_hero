import { describe, expect, it } from "vitest";
import { trialStack } from "./stack";

describe("trialStack (which stack is this server? read from APP_STACK at run time)", () => {
  it("only the exact value `real` is the real app: no marker", () => {
    expect(trialStack({ APP_STACK: "real" })).toBeNull();
    expect(trialStack({ APP_STACK: " real " })).toBeNull();
  });

  it("a named trial stack is a trial with its name", () => {
    for (const name of ["dev", "stage", "e2e", "ci"]) expect(trialStack({ APP_STACK: name })).toEqual({ name });
  });

  it("the safe default: a missing or empty flag is a trial (a marker too many is a nuisance, a marker missing is the danger)", () => {
    expect(trialStack({})).toEqual({ name: null });
    expect(trialStack({ APP_STACK: "" })).toEqual({ name: null });
    expect(trialStack({ APP_STACK: "   " })).toEqual({ name: null });
  });

  it("anything that is not exactly `real` stays a trial: other spellings, production-looking words", () => {
    for (const v of ["Real", "REAL", "true", "1", "production", "prod", "real!", "real app"]) expect(trialStack({ APP_STACK: v }), v).not.toBeNull();
    expect(trialStack({ APP_STACK: "prod" })).toEqual({ name: "prod" });
  });

  it("a value that is not a plain short name is shown without a name (never put raw text on screen)", () => {
    for (const v of ["<b>x</b>", "a b", "x".repeat(30), "ทดลอง", "Stage"]) expect(trialStack({ APP_STACK: v }), v).toEqual({ name: null });
  });

  it("NODE_ENV says nothing: stage and e2e are production builds", () => {
    expect(trialStack({ NODE_ENV: "production" })).toEqual({ name: null });
    expect(trialStack({ NODE_ENV: "production", APP_STACK: "stage" })).toEqual({ name: "stage" });
    expect(trialStack({ NODE_ENV: "development", APP_STACK: "real" })).toBeNull();
  });
});
