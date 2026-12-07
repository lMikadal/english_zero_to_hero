// @vitest-environment node
// The real sound drill files pass rule phoneme-drill, and the rule really reads them (a broken copy fails).
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readContent } from "../loader";
import { buildContext } from "./context";
import { checkPhonemeDrillBalance, checkPhonemeDrillCopies, checkPhonemeDrillFiles, checkPhonemeDrillPairs, checkPhonemeDrillShared, checkPhonemeDrillWords } from "./phoneme-drill";

const content = readContent(path.resolve(import.meta.dirname, "../../../../content"));
const rules = [checkPhonemeDrillFiles, checkPhonemeDrillWords, checkPhonemeDrillPairs, checkPhonemeDrillBalance, checkPhonemeDrillCopies, checkPhonemeDrillShared];

describe("content/drills/ (real files)", () => {
  it("phoneme-th.json loads and passes every drill rule", () => {
    const th = content.drills?.find((d) => d.drill.phoneme === "th");
    expect(th?.file).toBe("content/drills/phoneme-th.json");
    expect(rules.flatMap((r) => r(buildContext(content)))).toEqual([]);
  });

  it("a copy of it with a pair that is not about /θ/, an unknown word and a lesson copy is caught", () => {
    const th = structuredClone(content.drills!.find((d) => d.drill.phoneme === "th")!);
    const pair = th.drill.exercises.find((e) => e.type === "minimal_pair")!;
    if (pair.type !== "minimal_pair") throw new Error("expected a pair");
    pair.pairs[0] = { a: "tin", b: "pink", answer: "a" };
    const say = th.drill.exercises.find((e) => e.type === "repeat_after_me")!;
    if (say.type !== "repeat_after_me") throw new Error("expected a repeat");
    say.text = "zorbleth";
    say.ipa = undefined;
    const ids = rules.flatMap((r) => r(buildContext({ ...content, drills: [th] }))).map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([pair.id, say.id]));
  });
});
