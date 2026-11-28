// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkIrregularFormPractice } from "./irregular-form-practice";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const say = (n: number, text: string): Exercise => ({ id: exId(78, "speak", n), type: "repeat_after_me", instruction, text });
const fill = (answer: string[]): Exercise => ({ id: exId(78, "write", 1), type: "fill_blank", instruction, text: "We ___ home.", answer } as Exercise);
const run = (exs: Exercise[]) => checkIrregularFormPractice(buildContext(data([lessonFile(78, [], exs)], [vocabFile([vocabItem({ id: "v-cat" })])])));
const forms = (out: ReturnType<typeof run>) => out.map((p) => /"(\w+)"/.exec(p.message)![1]);

describe("irregular-form-practice (warning): each form of a past-irregular day needs 3 uses in its week and one production item", () => {
  it("warns for a form used fewer than 3 times or never produced", () => {
    const exs = [say(1, "We went home."), say(2, "We went out."), say(3, "We went in."), say(4, "Leo saw it."), fill(["went"])];
    const out = run(exs);
    expect(forms(out)).not.toContain("went");
    expect(forms(out)).toContain("saw");
    expect(out[0]).toMatchObject({ rule: "irregular-form-practice", severity: "warning" });
  });
  it("a form with 3 uses but no production item still warns, and says why", () => {
    const out = run([say(1, "We went home."), say(2, "We went out."), say(3, "We went in.")]);
    const went = out.find((p) => forms([p])[0] === "went")!;
    expect(went.message).toContain("production");
  });
  it("counts a fill_blank answer, a translation model answer, an arrange answer and a dictation as production", () => {
    const tr = { id: exId(78, "write", 2), type: "translate_th_en", instruction, th: "เมื่อวานเราไป", accept: ["We went yesterday"] } as Exercise;
    const aw = { id: exId(78, "write", 3), type: "arrange_words", instruction, words: ["went", "We"], answer: "We went" } as Exercise;
    const dic = { id: exId(78, "listen", 4), type: "dictation", instruction, audioText: "We went home" } as Exercise;
    for (const prod of [tr, aw, dic]) {
      const out = run([say(1, "We went home."), say(2, "We went out."), say(3, "We went in."), prod]);
      expect(forms(out), prod.type).not.toContain("went");
    }
  });
  it("ignores forms whose teaching day has no lesson (placeholder day 85)", () => {
    expect(forms(run([say(1, "We went home.")]))).not.toContain("drew");
  });
});
