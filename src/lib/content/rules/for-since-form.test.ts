// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkForSinceForm } from "./for-since-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const say = (text: string): Exercise => ({ id: exId(162, "speak"), type: "repeat_after_me", instruction, text });
const run = (text: string) => checkForSinceForm(buildContext(data([lessonFile(162, [], [say(text)])], [vocabFile([vocabItem({ id: "v-cat" })])])));
const rules = (t: string) => run(t).map((p) => `${p.rule}:${p.severity ?? "error"}`);

describe("for-since-form (error): the classic mistakes with for and since", () => {
  it("since + a length of time, for + a year or a starting point", () => {
    for (const t of ["I have lived here since two years.", "She has worked here since ten years.", "He has played since a year.", "I have lived here for 2019.", "She has worked here for last year.", "I have lived here for March 2019."]) expect(rules(t), t).toContain("for-since-form:error");
    for (const t of ["I have lived here since 2019.", "I have lived here since March.", "I have lived here for two years.", "I have lived here since two years ago.", "I have worked here for ten years.", "It is for Monday.", "He has played since he was six."]) expect(rules(t).filter((r) => r.startsWith("for-since")), t).toEqual([]);
  });
  it("present simple of live / work / know with since or for + years, and How long do you live", () => {
    for (const t of ["I live here since 2019.", "She works here since March.", "I live in Bangkok for ten years.", "He knows Ann for five years.", "How long do you live here?", "How long does she know Ann?"]) expect(rules(t), t).toContain("for-since-form:error");
    for (const t of ["I live in Bangkok.", "She works here.", "I study for two hours every day.", "I stayed in Bangkok for ten years.", "I will stay for two months.", "How long have you lived here?", "How long does it take?", "How long do you stay?", "I want to live there for two years.", "The course lasts for two years."]) expect(rules(t).filter((r) => r.startsWith("for-since")), t).toEqual([]);
  });
});
