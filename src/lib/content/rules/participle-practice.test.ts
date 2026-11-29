// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkParticiplePractice } from "./participle-practice";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const say = (n: number, text: string): Exercise => ({ id: exId(152, "speak", n), type: "repeat_after_me", instruction, text });
const fill = (answer: string[]): Exercise => ({ id: exId(152, "write", 1), type: "fill_blank", instruction, text: "I have ___ it.", answer } as Exercise);
const run = (exs: Exercise[]) => checkParticiplePractice(buildContext(data([lessonFile(152, [], exs)], [vocabFile([vocabItem({ id: "v-cat" })])])));
const forms = (out: ReturnType<typeof run>) => out.map((p) => /"(\w+)"/.exec(p.message)![1]);

describe("participle-practice (warning): an unlocked participle needs 3 uses in its week and one production item", () => {
  it("warns for a participle whose day has a lesson and that is practised too little, and not for a practised one", () => {
    const out = run([say(1, "I have seen it."), say(2, "She has seen it."), say(3, "We have seen it."), say(4, "I have eaten it."), fill(["seen"])]);
    expect(forms(out)).not.toContain("seen");
    expect(forms(out)).toContain("eaten");
    expect(out[0]).toMatchObject({ rule: "participle-practice", severity: "warning" });
  });
  it("three uses without a production item still warn", () => {
    const out = run([say(1, "I have seen it."), say(2, "She has seen it."), say(3, "We have seen it.")]);
    expect(out.find((p) => forms([p])[0] === "seen")!.message).toContain("production");
  });
  it("ignores participles whose gate day has no lesson (a placeholder in a later week)", () => {
    expect(forms(run([say(1, "I have seen it.")]))).not.toContain("driven");
  });
});
