// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkLiteralEscape } from "./literal-escape";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const note = (bodyTh: string): Exercise => ({ id: exId(78, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh, examples: [{ en: "We went.", th: "ก" }], structures: ["past-irregular"] }) as Exercise;
const run = (ex: Exercise, items = [vocabItem({ id: "v-cat" })]) => checkLiteralEscape(buildContext(data([lessonFile(78, [], [ex])], [vocabFile(items)])));

describe("literal-escape (error): a backslash followed by n or t shows on screen", () => {
  it("flags the two characters \\n and \\t in any learner-visible string", () => {
    expect(run(note("บรรทัดหนึ่ง\\nบรรทัดสอง"))).toHaveLength(1);
    expect(run(note("คอลัมน์\\tคอลัมน์"))).toHaveLength(1);
    const out = run(note("บรรทัดหนึ่ง\\nบรรทัดสอง"));
    expect(out[0]).toMatchObject({ rule: "literal-escape", id: "d078-listen-01" });
    expect(out[0].message).toContain("bodyTh");
  });
  it("is quiet for a real line break, a normal backslash-free text and a path-like backslash before another letter", () => {
    expect(run(note("บรรทัดหนึ่ง\nบรรทัดสอง"))).toEqual([]);
    expect(run(note("ธรรมดา"))).toEqual([]);
    expect(run(note("a\\b"))).toEqual([]);
  });
  it("reads vocab entries too", () => {
    const item = { ...vocabItem({ id: "v-cat" }), th: "แมว\\n" };
    expect(run(note("ธรรมดา"), [item])).toHaveLength(1);
  });
});
